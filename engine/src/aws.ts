// 発言生成Lambdaと判定Lambdaで共通の、Bedrock・DynamoDBの呼び出し。Azure のモデルは azure.ts に任せる
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message as BedrockMessage,
  type Tool,
} from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { Message } from '@agorawl/contract';
import { azureConverse, azureConverseWithSearch, isAzureModel } from './azure';
import { logConverse, textOf } from './converse-output';
import { OutputFormatError } from './errors';
import { createSearchResponder, SEARCH_TOOL_DESCRIPTION, SEARCH_TOOL_NAME, SEARCH_TOOL_PARAMETERS } from './search-tool';

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const bedrock = new BedrockRuntimeClient({});

/** システムプロンプトと1つのユーザーメッセージでモデルを呼び、本文を返す(→ textOf) */
export async function converse(
  modelId: string,
  system: string,
  user: string,
  inferenceConfig: { maxTokens: number; temperature: number },
): Promise<string> {
  if (isAzureModel(modelId)) return azureConverse(modelId, system, user, inferenceConfig);
  const res = await bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: user }] }],
      inferenceConfig,
    }),
  );
  logConverse(modelId, res);
  return textOf(res, modelId);
}

/** 議論の全発言を turn 順に読む */
export async function loadMessages(table: string, debateId: string): Promise<Message[]> {
  const items: Message[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const res = await ddb.send(
      new QueryCommand({
        TableName: table,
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

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} が設定されていません`);
  return value;
}

const SEARCH_TOOL: Tool = {
  toolSpec: {
    name: SEARCH_TOOL_NAME,
    description: SEARCH_TOOL_DESCRIPTION,
    inputSchema: { json: SEARCH_TOOL_PARAMETERS },
  },
};

/**
 * 検索の道具を渡してモデルを呼ぶ。モデルが検索を依頼したら onSearch で調べて結果を返し、
 * 最終的な本文を返す。検索は maxSearches 回まで。
 */
export async function converseWithSearch(params: {
  modelId: string;
  system: string;
  user: string;
  inferenceConfig: { maxTokens: number; temperature: number };
  maxSearches: number;
  onSearch: (query: string) => Promise<string>;
}): Promise<string> {
  if (isAzureModel(params.modelId)) return azureConverseWithSearch(params);
  const { modelId, system, user, inferenceConfig, maxSearches, onSearch } = params;
  const answer = createSearchResponder(maxSearches, onSearch);
  const messages: BedrockMessage[] = [{ role: 'user', content: [{ text: user }] }];
  // 上限を超えて検索を依頼し続ける場合に備え、往復の回数にも上限を設ける
  for (let round = 0; round < maxSearches + 3; round++) {
    const res = await bedrock.send(
      new ConverseCommand({
        modelId,
        system: [{ text: system }],
        messages,
        toolConfig: { tools: [SEARCH_TOOL] },
        inferenceConfig,
      }),
    );
    logConverse(modelId, res);
    const content = res.output?.message?.content ?? [];
    const toolUses = content.flatMap((b) => (b.toolUse ? [b.toolUse] : []));
    if (res.stopReason !== 'tool_use' || toolUses.length === 0) return textOf(res, modelId);

    messages.push({ role: 'assistant', content });
    const results: ContentBlock[] = [];
    for (const use of toolUses) {
      const query = String((use.input as { query?: unknown } | undefined)?.query ?? '').trim();
      const text = await answer(query);
      results.push({ toolResult: { toolUseId: use.toolUseId, content: [{ text }] } });
    }
    messages.push({ role: 'user', content: results });
  }
  throw new OutputFormatError('検索の依頼が続き、発言が出力されませんでした');
}
