// POST /debates の「同時に実行できる議論は全体で1件」と「議論の開始の通知」。仕様: docs/04-app/README.md「POST /debates」
import { beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ListExecutionsCommand, SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

type Handler = (typeof import('../src/http'))['handler'];
let handler: Handler;

beforeAll(async () => {
  process.env.DEBATES_TABLE = 'Debates';
  process.env.MESSAGES_TABLE = 'Messages';
  process.env.STATE_MACHINE_ARN = 'arn:aws:states:ap-northeast-1:000000000000:stateMachine:Debate';
  process.env.NOTIFY_TOPIC_ARN = 'arn:aws:sns:ap-northeast-1:000000000000:Admin';
  process.env.WEB_ORIGIN = 'https://example.cloudfront.net';
  process.env.DEBATE_DEFAULTS = JSON.stringify({
    participants: [
      { role: 'pro', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
      { role: 'con', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
    ],
    judges: [{ modelId: 'global.anthropic.claude-opus-4-6-v1' }],
    models: [{ modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0', name: 'Claude Haiku 4.5', feature: '速い' }],
    judgeModels: [{ modelId: 'global.anthropic.claude-opus-4-6-v1', name: 'Claude Opus 4.6', feature: '深く読む' }],
  });
  ({ handler } = await import('../src/http'));
});

const event = {
  routeKey: 'POST /debates',
  body: JSON.stringify({ theme: '虎と熊はどちらが強いか', positions: { pro: '虎派', con: '熊派' }, maxTurns: 10 }),
  requestContext: { authorizer: { jwt: { claims: { sub: 'user-1' } } } },
};

/** クライアントの send。受け取ったコマンドの種類で確かめる */
type Send = Mock<(cmd: unknown) => Promise<unknown>>;
let sfnSend: Send;
let ddbSend: Send;
let snsSend: Send;

function mockRunning(count: number) {
  sfnSend.mockImplementation(async (cmd: unknown) => {
    if (cmd instanceof ListExecutionsCommand) {
      return { executions: Array.from({ length: count }, (_, i) => ({ name: `debate-${i}` })) };
    }
    return {};
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  sfnSend = vi.spyOn(SFNClient.prototype, 'send') as unknown as Send;
  ddbSend = vi.spyOn(DynamoDBDocumentClient.prototype, 'send') as unknown as Send;
  ddbSend.mockResolvedValue({});
  snsSend = vi.spyOn(SNSClient.prototype, 'send') as unknown as Send;
  snsSend.mockResolvedValue({});
});

describe('POST /debates: 同時に実行できる議論', () => {
  it('実行中の議論があれば409を返し、保存も起動もしない', async () => {
    mockRunning(1);
    const res = await handler(event);
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body).message).toBe('実行中の議論があります。終わってから作ってください');
    expect(ddbSend.mock.calls.some(([c]) => c instanceof PutCommand)).toBe(false);
    expect(sfnSend.mock.calls.some(([c]) => c instanceof StartExecutionCommand)).toBe(false);
    expect(snsSend).not.toHaveBeenCalled();
  });

  it('実行中の議論がなければ、保存して起動し、201を返す', async () => {
    mockRunning(0);
    const res = await handler(event);
    expect(res.statusCode).toBe(201);
    expect(ddbSend.mock.calls.some(([c]) => c instanceof PutCommand)).toBe(true);
    expect(sfnSend.mock.calls.some(([c]) => c instanceof StartExecutionCommand)).toBe(true);
    const list = sfnSend.mock.calls.find(([c]) => c instanceof ListExecutionsCommand)?.[0] as ListExecutionsCommand;
    expect(list.input).toMatchObject({ statusFilter: 'RUNNING', stateMachineArn: process.env.STATE_MACHINE_ARN });
  });

  it('本文に誤りがあれば、実行中の議論を数える前に400を返す', async () => {
    mockRunning(1);
    const res = await handler({ ...event, body: '{}' });
    expect(res.statusCode).toBe(400);
    expect(sfnSend).not.toHaveBeenCalled();
  });
});

describe('POST /debates: 議論の開始の通知', () => {
  it('議論を始めたら、管理者のトピックに発行する', async () => {
    mockRunning(0);
    const res = await handler(event);
    expect(res.statusCode).toBe(201);
    const { debateId } = JSON.parse(res.body) as { debateId: string };
    const pub = snsSend.mock.calls.find(([c]) => c instanceof PublishCommand)?.[0] as PublishCommand;
    expect(pub.input.TopicArn).toBe(process.env.NOTIFY_TOPIC_ARN);
    expect(pub.input.Subject).toBe('[Agorawl] 議論が始まりました: 虎と熊はどちらが強いか');
    expect(pub.input.Message).toContain(`議論の画面: https://example.cloudfront.net/debates/${debateId}`);
  });

  it('送れなくても、議論は始まり201を返す', async () => {
    mockRunning(0);
    snsSend.mockRejectedValue(new Error('SNS is down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await handler(event);
    expect(res.statusCode).toBe(201);
    expect(sfnSend.mock.calls.some(([c]) => c instanceof StartExecutionCommand)).toBe(true);
  });

  it('12ターン以上は400で、通知もしない', async () => {
    mockRunning(0);
    const res = await handler({ ...event, body: JSON.stringify({ theme: 't', positions: { pro: 'a', con: 'b' }, maxTurns: 12 }) });
    expect(res.statusCode).toBe(400);
    expect(snsSend).not.toHaveBeenCalled();
  });
});