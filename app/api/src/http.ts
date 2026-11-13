// HTTP API用Lambda。4つのルートを1つのLambdaで受ける。仕様: docs/04-app/README.md「HTTP API」
import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ListExecutionsCommand, SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { INDEX_NAMES, LIST_KEY, type Debate, type EngineStartInput, type Message } from '@agorawl/contract';
import {
  BadRequestError,
  buildDebate,
  buildStartNotice,
  decodeCursor,
  encodeCursor,
  parseDefaults,
  listModels,
  parseLimit,
  toSummary,
  visibleMessages,
  withoutListKey,
} from './logic';
import type { CreateDebateResponse, ErrorResponse, GetDebateResponse, ListDebatesResponse } from './types';

/** API Gateway(HTTP API、ペイロード2.0、JWTオーソライザー)から届くイベントのうち、使う部分 */
interface HttpEvent {
  routeKey: string;
  body?: string;
  isBase64Encoded?: boolean;
  pathParameters?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  requestContext: { authorizer?: { jwt?: { claims?: Record<string, unknown> } } };
}

interface HttpResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const sfn = new SFNClient({});
const sns = new SNSClient({});

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`環境変数 ${name} が設定されていません`);
  return v;
};
const DEBATES_TABLE = env('DEBATES_TABLE');
const MESSAGES_TABLE = env('MESSAGES_TABLE');
const STATE_MACHINE_ARN = env('STATE_MACHINE_ARN');
const DEFAULTS = parseDefaults(process.env.DEBATE_DEFAULTS);
const NOTIFY_TOPIC_ARN = env('NOTIFY_TOPIC_ARN');
const WEB_ORIGIN = env('WEB_ORIGIN');

const json = (statusCode: number, body: unknown): HttpResult => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
});
const error = (statusCode: number, message: string, errors?: string[]) =>
  json(statusCode, { message, ...(errors?.length ? { errors } : {}) } satisfies ErrorResponse);

export async function handler(event: HttpEvent): Promise<HttpResult> {
  try {
    switch (event.routeKey) {
      case 'POST /debates':
        return await createDebate(event);
      case 'GET /debates':
        return await listDebates(event);
      case 'GET /debates/{debateId}':
        return await getDebate(event);
      case 'GET /models':
        return json(200, listModels(DEFAULTS));
      default:
        return error(404, '見つかりません');
    }
  } catch (err) {
    if (err instanceof BadRequestError) return error(400, err.message, err.errors);
    console.error(err);
    return error(500, 'サーバーでエラーが起きました');
  }
}

async function createDebate(event: HttpEvent): Promise<HttpResult> {
  const ownerId = event.requestContext.authorizer?.jwt?.claims?.sub;
  if (typeof ownerId !== 'string' || ownerId === '') throw new Error('トークンに sub がありません');
  const body = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const debate = buildDebate(body, DEFAULTS, { debateId: randomUUID(), ownerId, now: new Date().toISOString() });

  // 同時に実行できる議論は全体で1件(docs/04-app/README.md「同時に実行できる議論」)
  const running = await sfn.send(
    new ListExecutionsCommand({ stateMachineArn: STATE_MACHINE_ARN, statusFilter: 'RUNNING', maxResults: 1 }),
  );
  if ((running.executions ?? []).length > 0) {
    return error(409, '実行中の議論があります。終わってから作ってください');
  }

  await ddb.send(
    new PutCommand({
      TableName: DEBATES_TABLE,
      Item: debate,
      ConditionExpression: 'attribute_not_exists(debateId)',
    }),
  );

  const input: EngineStartInput = { debateId: debate.debateId };
  try {
    await sfn.send(
      new StartExecutionCommand({ stateMachineArn: STATE_MACHINE_ARN, name: debate.debateId, input: JSON.stringify(input) }),
    );
  } catch (err) {
    // 起動できなかった議論は failed にする(進まないまま running で残さない)
    console.error(err);
    await ddb.send(
      new UpdateCommand({
        TableName: DEBATES_TABLE,
        Key: { debateId: debate.debateId },
        UpdateExpression: 'SET #status = :failed',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':failed': 'failed' },
      }),
    );
    return error(500, '議論を始められませんでした');
  }
  console.log(JSON.stringify({ created: debate.debateId, ownerId, maxTurns: debate.maxTurns }));

  // 管理者にメールで知らせる。送れなくても議論は続ける(docs/04-app/README.md「議論の開始の通知」)
  try {
    const { subject, message } = buildStartNotice(debate, WEB_ORIGIN);
    await sns.send(new PublishCommand({ TopicArn: NOTIFY_TOPIC_ARN, Subject: subject, Message: message }));
  } catch (err) {
    console.error(JSON.stringify({ notifyFailed: debate.debateId, error: String(err) }));
  }
  return json(201, { debateId: debate.debateId } satisfies CreateDebateResponse);
}

async function listDebates(event: HttpEvent): Promise<HttpResult> {
  const q = event.queryStringParameters ?? {};
  const limit = parseLimit(q.limit);
  const res = await ddb.send(
    new QueryCommand({
      TableName: DEBATES_TABLE,
      IndexName: INDEX_NAMES.debatesByCreatedAt,
      KeyConditionExpression: 'listKey = :all',
      ExpressionAttributeValues: { ':all': LIST_KEY },
      ScanIndexForward: false,
      Limit: limit,
      ExclusiveStartKey: decodeCursor(q.cursor),
    }),
  );
  const nextCursor = encodeCursor(res.LastEvaluatedKey);
  const body: ListDebatesResponse = {
    items: ((res.Items ?? []) as Debate[]).map(toSummary),
    ...(nextCursor ? { nextCursor } : {}),
  };
  return json(200, body);
}

async function getDebate(event: HttpEvent): Promise<HttpResult> {
  const debateId = event.pathParameters?.debateId ?? '';
  const res = await ddb.send(new GetCommand({ TableName: DEBATES_TABLE, Key: { debateId } }));
  const debate = res.Item as Debate | undefined;
  if (!debate) return error(404, '議論が見つかりません');

  const messages: Message[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: MESSAGES_TABLE,
        KeyConditionExpression: 'debateId = :id',
        ExpressionAttributeValues: { ':id': debateId },
        ExclusiveStartKey: startKey,
      }),
    );
    messages.push(...((page.Items ?? []) as Message[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  const body: GetDebateResponse = {
    debate: withoutListKey(debate),
    messages: visibleMessages(messages, debate.status),
  };
  return json(200, body);
}
