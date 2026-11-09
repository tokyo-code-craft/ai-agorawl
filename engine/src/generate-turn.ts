// 発言生成Lambda。1回の呼び出しで1ターン分の発言を生成して保存する。
// 仕様: docs/03-engine/README.md「発言生成Lambdaの入出力」「実行方式と失敗時の扱い」「作戦メモ」「投了」
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { Debate, DebaterRole, EndReason, Message } from '@agorawl/contract';
import { classifyError } from './errors';
import { isExhausted, parseDebaterOutput, restoreMissingItems, shouldConcede } from './notes';
import {
  buildConcessionSystemPrompt,
  buildConcessionUserMessage,
  buildDebaterSystemPrompt,
  buildDebaterUserMessage,
  buildModeratorSystemPrompt,
  buildModeratorUserMessage,
} from './prompts';
import { planTurn, remainingTurns } from './turn-plan';

export interface GenerateTurnInput {
  debateId: string;
  turn: number;
}

export interface GenerateTurnOutput extends GenerateTurnInput {
  /** このターンで司会の総括を生成したら true */
  finished: boolean;
  endReason: EndReason | null;
  concededBy: DebaterRole | null;
}

// Bedrockの呼び出し設定(全役割で共通)
const INFERENCE_CONFIG = { maxTokens: 3000, temperature: 0.7 };

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const bedrock = new BedrockRuntimeClient({});

const DEBATES_TABLE = requireEnv('DEBATES_TABLE');
const MESSAGES_TABLE = requireEnv('MESSAGES_TABLE');

export async function handler(event: GenerateTurnInput): Promise<GenerateTurnOutput> {
  try {
    return await generateTurn(event);
  } catch (err) {
    throw classifyError(err);
  }
}

async function generateTurn({ debateId, turn }: GenerateTurnInput): Promise<GenerateTurnOutput> {
  const debateRes = await ddb.send(
    new GetCommand({ TableName: DEBATES_TABLE, Key: { debateId }, ConsistentRead: true }),
  );
  const debate = debateRes.Item as Debate | undefined;
  if (!debate) throw new Error(`議論が見つかりません: ${debateId}`);

  const messages = await loadMessages(debateId);

  // 再試行で既に保存済みなら、Bedrockを呼ばずに次へ進む
  const saved = messages.find((m) => m.turn === turn);
  if (saved) return outcome(debateId, turn, saved, messages);

  const history = messages.filter((m) => m.turn < turn);
  const plan = planTurn(turn, debate.maxTurns, history.some((m) => m.conceded || m.exhausted));
  const participant = debate.participants.find((p) => p.role === plan.role);
  if (!participant) throw new Error(`役割 ${plan.role} の参加者が設定されていません`);
  const modelId = participant.modelId;

  const base = { debateId, turn, role: plan.role, modelId, createdAt: '' };
  let message: Message;

  if (plan.role === 'moderator') {
    const content = await converse(
      modelId,
      buildModeratorSystemPrompt(debate.theme),
      buildModeratorUserMessage({ history, turn }),
    );
    message = { ...base, content };
  } else {
    const role = plan.role;
    const latestNotesOf = (r: DebaterRole) => [...history].reverse().find((m) => m.role === r)?.notes;
    const previousNotes = latestNotesOf(role);
    const output = await converse(
      modelId,
      buildDebaterSystemPrompt(role, debate.theme),
      buildDebaterUserMessage({
        role,
        history,
        previousNotes,
        turn,
        stage: plan.stage === 'opening' ? 'opening' : 'exchange',
        remaining: remainingTurns(turn, debate.maxTurns),
      }),
    );
    const parsed = parseDebaterOutput(output);
    const speech = parsed.speech;
    // モデルが消した項目は、前回の内容のまま戻す
    const notes = restoreMissingItems(parsed.notes, previousNotes);
    const conceded = shouldConcede(notes);
    // 引き分けはターン3以降、投了しなかった場合のみ判定する
    const exhausted =
      !conceded && turn >= 3 && isExhausted(notes, latestNotesOf(role === 'pro' ? 'con' : 'pro'));
    console.log(JSON.stringify({ debateId, turn, role, conceded, exhausted }));

    // 投了なら、負けを認める発言に差し替える(作戦メモはそのまま保存する)
    const content = conceded
      ? await converse(
          modelId,
          buildConcessionSystemPrompt(role, debate.theme),
          buildConcessionUserMessage({ role, history, notes, turn }),
        )
      : speech;
    message = { ...base, content, notes, conceded, exhausted };
  }
  message.createdAt = new Date().toISOString();

  try {
    await ddb.send(
      new PutCommand({
        TableName: MESSAGES_TABLE,
        Item: message,
        ConditionExpression: 'attribute_not_exists(#turn)',
        ExpressionAttributeNames: { '#turn': 'turn' },
      }),
    );
  } catch (err) {
    // 同じターンが既に保存されている場合は、保存済みとして扱う
    if (!(err instanceof ConditionalCheckFailedException)) throw err;
  }

  return outcome(debateId, turn, message, [...history, message]);
}

/** 保存したターンの発言から、終了したか・終了理由を返す */
function outcome(debateId: string, turn: number, message: Message, messages: Message[]): GenerateTurnOutput {
  if (message.role !== 'moderator') {
    return { debateId, turn, finished: false, endReason: null, concededBy: null };
  }
  const conceded = messages.find((m) => m.conceded);
  const exhausted = messages.find((m) => m.exhausted);
  return {
    debateId,
    turn,
    finished: true,
    endReason: conceded ? 'conceded' : exhausted ? 'exhausted' : 'maxTurns',
    concededBy: conceded ? (conceded.role as DebaterRole) : null,
  };
}

async function converse(modelId: string, system: string, user: string): Promise<string> {
  const res = await bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: user }] }],
      inferenceConfig: INFERENCE_CONFIG,
    }),
  );
  // 推論の過程(reasoningContent)を返すモデルもあるため、text のブロックだけを使う
  const text = (res.output?.message?.content ?? [])
    .map((block) => block.text ?? '')
    .join('')
    .trim();
  if (!text) throw new Error(`モデルの応答に本文がありません: ${modelId}`);
  return text;
}

async function loadMessages(debateId: string): Promise<Message[]> {
  const items: Message[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const res = await ddb.send(
      new QueryCommand({
        TableName: MESSAGES_TABLE,
        KeyConditionExpression: 'debateId = :id',
        ExpressionAttributeValues: { ':id': debateId },
        ConsistentRead: true,
        ExclusiveStartKey: startKey,
      }),
    );
    items.push(...((res.Items ?? []) as Message[]));
    startKey = res.LastEvaluatedKey;
  } while (startKey);
  return items.sort((a, b) => a.turn - b.turn);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} が設定されていません`);
  return value;
}
