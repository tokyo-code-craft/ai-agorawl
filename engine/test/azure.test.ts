import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aws-sdk/client-secrets-manager', () => ({
  SecretsManagerClient: class {
    send = vi.fn(async () => ({
      SecretString: JSON.stringify({ endpoint: 'https://example.services.ai.azure.com/', apiKey: 'k' }),
    }));
  },
  GetSecretValueCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

import {
  azureConverse,
  azureConverseWithSearch,
  isAzureModel,
  resetConnectionForTest,
  toConverseResult,
} from '../src/azure';
import { OutputFormatError, TransientError } from '../src/errors';

const CONFIG = { maxTokens: 8000, temperature: 0.7 };

function reply(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

const answer = (content: string, finish = 'stop') => ({
  choices: [{ finish_reason: finish, message: { role: 'assistant' as const, content } }],
  usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
});

const toolCall = (id: string, query: string, extra: Record<string, unknown> = {}) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        role: 'assistant' as const,
        content: null,
        tool_calls: [{ id, type: 'function' as const, function: { name: 'search', arguments: JSON.stringify({ query }) } }],
        ...extra,
      },
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
});

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.AZURE_SECRET_NAME = 'agorawl/azure-foundry';
  resetConnectionForTest();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** n 回目の呼び出しで送った本文 */
const sentBody = (n: number) => JSON.parse(fetchMock.mock.calls[n]![1].body as string);

describe('isAzureModel', () => {
  it('azure/ で始まれば Azure のモデル', () => {
    expect(isAzureModel('azure/grok-4.6')).toBe(true);
    expect(isAzureModel('jp.anthropic.claude-haiku-4-5-20251001-v1:0')).toBe(false);
  });
});

describe('toConverseResult', () => {
  it('終わった理由を Bedrock の言い方にそろえる', () => {
    expect(toConverseResult(answer('a', 'stop')).stopReason).toBe('end_turn');
    expect(toConverseResult(answer('a', 'tool_calls')).stopReason).toBe('tool_use');
    expect(toConverseResult(answer('a', 'length')).stopReason).toBe('max_tokens');
  });

  it('本文と出力のトークン数を移す', () => {
    const r = toConverseResult(answer('本文'));
    expect(r.output?.message?.content).toEqual([{ text: '本文' }]);
    expect(r.usage?.outputTokens).toBe(20);
  });
});

describe('azureConverse', () => {
  it('デプロイの名前・システムプロンプト・呼び出し設定を送り、本文を返す', async () => {
    fetchMock.mockResolvedValueOnce(reply(answer('  本文 ')));
    await expect(azureConverse('azure/grok-4.6', 'sys', 'user', CONFIG)).resolves.toBe('本文');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://example.services.ai.azure.com/openai/v1/chat/completions');
    expect(init.headers['api-key']).toBe('k');
    expect(sentBody(0)).toMatchObject({
      model: 'grok-4.6',
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'user' },
      ],
      max_completion_tokens: 8000,
      temperature: 0.7,
    });
    expect(sentBody(0).tools).toBeUndefined();
  });

  it('最大トークン数で切れたら OutputFormatError', async () => {
    fetchMock.mockResolvedValueOnce(reply(answer('<speech>途中', 'length')));
    await expect(azureConverse('azure/m', 's', 'u', CONFIG)).rejects.toThrow(OutputFormatError);
  });

  it('429 と 500 以上は TransientError(再試行する)', async () => {
    fetchMock.mockResolvedValueOnce(reply('rate limit', 429));
    await expect(azureConverse('azure/m', 's', 'u', CONFIG)).rejects.toThrow(TransientError);
    fetchMock.mockResolvedValueOnce(reply('down', 503));
    await expect(azureConverse('azure/m', 's', 'u', CONFIG)).rejects.toThrow(TransientError);
  });

  it('通信の失敗は TransientError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(azureConverse('azure/m', 's', 'u', CONFIG)).rejects.toThrow(TransientError);
  });

  it('それ以外のエラー(デプロイの名前の誤りなど)は再試行しない', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"error":{"code":"unknown_model"}}', 400));
    const err = await azureConverse('azure/m', 's', 'u', CONFIG).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(TransientError);
  });
});

describe('azureConverseWithSearch', () => {
  it('道具の呼び出しに検索の結果を返し、最後の本文を返す', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(toolCall('c1', '働き方', { reasoning_content: '考え' })))
      .mockResolvedValueOnce(reply(answer('<speech>本文</speech>')));
    const onSearch = vi.fn(async (q: string) => `結果:${q}`);
    const out = await azureConverseWithSearch({
      modelId: 'azure/m',
      system: 's',
      user: 'u',
      inferenceConfig: CONFIG,
      maxSearches: 3,
      onSearch,
    });
    expect(out).toBe('<speech>本文</speech>');
    expect(onSearch).toHaveBeenCalledWith('働き方');
    expect(sentBody(0).tools[0].function.name).toBe('search');
    const second = sentBody(1).messages;
    // モデルが返した assistant のメッセージ(考える過程を含む)をそのまま返す
    expect(second[2]).toMatchObject({ role: 'assistant', reasoning_content: '考え' });
    expect(second[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '結果:働き方' });
  });

  it('上限を超えた検索には、上限に達したと返す', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(toolCall('c1', 'a')))
      .mockResolvedValueOnce(reply(toolCall('c2', 'b')))
      .mockResolvedValueOnce(reply(answer('本文')));
    const onSearch = vi.fn(async () => '結果');
    await azureConverseWithSearch({
      modelId: 'azure/m',
      system: 's',
      user: 'u',
      inferenceConfig: CONFIG,
      maxSearches: 1,
      onSearch,
    });
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(sentBody(2).messages.at(-1).content).toContain('検索の上限');
  });

  it('検索の依頼が続いたら OutputFormatError', async () => {
    fetchMock.mockImplementation(async () => reply(toolCall('c', 'q')));
    await expect(
      azureConverseWithSearch({
        modelId: 'azure/m',
        system: 's',
        user: 'u',
        inferenceConfig: CONFIG,
        maxSearches: 1,
        onSearch: async () => '結果',
      }),
    ).rejects.toThrow(OutputFormatError);
  });
});
