// 発言生成Lambda。1回の呼び出しで1ターン分の発言を生成して保存する。
// 仕様: docs/03-engine/README.md「発言生成Lambdaの入出力」「実行方式と失敗時の扱い」
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { Debate, Message } from '@agorawl/contract';
import { classifyError } from './errors';
import { buildSystemPrompt, buildUserMessage } from './prompts';
import { planTurn } from './turn-plan';

export interface GenerateTurnInput {
  debateId: string;
  turn: number;
}

export type GenerateTurnOutput = GenerateTurnInput;

// Bedrockの呼び出し設定(全役割で共通)
const INFERENCE_CONFIG = { maxTokens: 1500, temperature: 0.7 };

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
  if (messages.some((m) => m.turn === turn)) return { debateId, turn };

  const plan = planTurn(turn, debate.maxTurns);
  const participant = debate.participants.find((p) => p.role === plan.role);
  if (!participant) throw new Error(`役割 ${plan.role} の参加者が設定されていません`);

  const history = messages.filter((m) => m.turn < turn);
  const res = await bedrock.send(
    new ConverseCommand({
      modelId: participant.modelId,
      system: [{ text: buildSystemPrompt(plan.role, debate.theme) }],
      messages: [
        {
          role: 'user',
          content: [
            {
              text: buildUserMessage({
                history,
                turn,
                stage: plan.stage,
                stageOf: (t) => planTurn(t, debate.maxTurns).stage,
              }),
            },
          ],
        },
      ],
      inferenceConfig: INFERENCE_CONFIG,
    }),
  );

  // 推論の過程(reasoningContent)を返すモデルもあるため、text のブロックだけを使う
  const content = (res.output?.message?.content ?? [])
    .map((block) => block.text ?? '')
    .join('')
    .trim();
  if (!content) throw new Error(`モデルの応答に本文がありません: ${participant.modelId}`);

  const message: Message = {
    debateId,
    turn,
    role: plan.role,
    modelId: participant.modelId,
    content,
    createdAt: new Date().toISOString(),
  };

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

  return { debateId, turn };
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
