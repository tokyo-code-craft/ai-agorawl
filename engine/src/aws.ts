// 発言生成Lambdaと判定Lambdaで共通の、Bedrock・DynamoDBの呼び出し
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { Message } from '@agorawl/contract';

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const bedrock = new BedrockRuntimeClient({});

/** システムプロンプトと1つのユーザーメッセージでモデルを呼び、本文(text のブロック)を返す */
export async function converse(
  modelId: string,
  system: string,
  user: string,
  inferenceConfig: { maxTokens: number; temperature: number },
): Promise<string> {
  const res = await bedrock.send(
    new ConverseCommand({
      modelId,
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: user }] }],
      inferenceConfig,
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
