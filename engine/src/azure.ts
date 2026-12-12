// Azure(Microsoft Foundry)のモデルの呼び出し。Chat Completions で呼び、応答を Converse と同じ形にそろえる。
// 仕様: docs/03-engine/README.md「Azure のモデルの呼び出し」、docs/01-architecture/README.md「AWS からの呼び出し」
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { logConverse, textOf, type ConverseResult } from './converse-output';
import { OutputFormatError, TransientError } from './errors';
import {
  createSearchResponder,
  SEARCH_TOOL_DESCRIPTION,
  SEARCH_TOOL_NAME,
  SEARCH_TOOL_PARAMETERS,
} from './search-tool';

const AZURE_PREFIX = 'azure/';

/** 1回の呼び出しの時間切れ */
const REQUEST_TIMEOUT_MS = 3 * 60 * 1000;

/** modelId が Azure のモデルを指すか(`azure/<デプロイの名前>`) */
export function isAzureModel(modelId: string): boolean {
  return modelId.startsWith(AZURE_PREFIX);
}

interface Connection {
  endpoint: string;
  apiKey: string;
}

let connection: Promise<Connection> | undefined;

/** 接続情報をシークレットから読む。Lambda が動いている間は使い回す */
function loadConnection(): Promise<Connection> {
  connection ??= readConnection().catch((err) => {
    connection = undefined; // 失敗したら次の呼び出しで読み直す
    throw err;
  });
  return connection;
}

async function readConnection(): Promise<Connection> {
  const name = process.env.AZURE_SECRET_NAME;
  if (!name) throw new Error('環境変数 AZURE_SECRET_NAME が設定されていません');
  const res = await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: name }));
  const value = JSON.parse(res.SecretString ?? '{}') as Partial<Connection>;
  if (!value.endpoint || !value.apiKey) throw new Error(`シークレット ${name} に endpoint と apiKey がありません`);
  return { endpoint: value.endpoint.replace(/\/+$/, ''), apiKey: value.apiKey };
}

/** テスト用: 使い回している接続情報を捨てる */
export function resetConnectionForTest(): void {
  connection = undefined;
}

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[]; [key: string]: unknown }
  | { role: 'tool'; tool_call_id: string; content: string };

interface ChatResponse {
  choices?: Array<{ finish_reason?: string; message?: ChatMessage & { role: 'assistant' } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

const STOP_REASONS: Record<string, ConverseResult['stopReason']> = {
  stop: 'end_turn',
  tool_calls: 'tool_use',
  length: 'max_tokens',
  content_filter: 'content_filtered',
};

/** Chat Completions の応答を、Converse の応答の形にそろえる(ログと textOf を共通にするため) */
export function toConverseResult(res: ChatResponse): ConverseResult {
  const choice = res.choices?.[0];
  const content = choice?.message?.content;
  return {
    stopReason: STOP_REASONS[choice?.finish_reason ?? ''] ?? (choice?.finish_reason as ConverseResult['stopReason']),
    output: { message: { role: 'assistant', content: content ? [{ text: content }] : [] } },
    usage: {
      inputTokens: res.usage?.prompt_tokens ?? 0,
      outputTokens: res.usage?.completion_tokens ?? 0,
      totalTokens: res.usage?.total_tokens ?? 0,
    },
  };
}

async function chat(
  modelId: string,
  messages: ChatMessage[],
  inferenceConfig: { maxTokens: number; temperature: number },
  withSearchTool: boolean,
): Promise<ChatResponse> {
  const { endpoint, apiKey } = await loadConnection();
  const body = {
    model: modelId.slice(AZURE_PREFIX.length),
    messages,
    max_completion_tokens: inferenceConfig.maxTokens,
    temperature: inferenceConfig.temperature,
    ...(withSearchTool && {
      tools: [
        {
          type: 'function',
          function: { name: SEARCH_TOOL_NAME, description: SEARCH_TOOL_DESCRIPTION, parameters: SEARCH_TOOL_PARAMETERS },
        },
      ],
    }),
  };
  let res: Response;
  try {
    res = await fetch(`${endpoint}/openai/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    // 通信の失敗と時間切れ
    throw new TransientError(`Azure の呼び出しに失敗しました: ${modelId}: ${(err as Error).message}`, { cause: err });
  }
  const text = await res.text();
  if (!res.ok) {
    const message = `Azure の呼び出しが ${res.status} を返しました: ${modelId}: ${text.slice(0, 500)}`;
    if (res.status === 429 || res.status >= 500) throw new TransientError(message);
    throw new Error(message);
  }
  return JSON.parse(text) as ChatResponse;
}

/** システムプロンプトと1つのユーザーメッセージで Azure のモデルを呼び、本文を返す */
export async function azureConverse(
  modelId: string,
  system: string,
  user: string,
  inferenceConfig: { maxTokens: number; temperature: number },
): Promise<string> {
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  const result = toConverseResult(await chat(modelId, messages, inferenceConfig, false));
  logConverse(modelId, result);
  return textOf(result, modelId);
}

/** 検索の道具を渡して Azure のモデルを呼ぶ。往復のしかたは Bedrock の converseWithSearch と同じ */
export async function azureConverseWithSearch(params: {
  modelId: string;
  system: string;
  user: string;
  inferenceConfig: { maxTokens: number; temperature: number };
  maxSearches: number;
  onSearch: (query: string) => Promise<string>;
}): Promise<string> {
  const { modelId, system, user, inferenceConfig, maxSearches, onSearch } = params;
  const answer = createSearchResponder(maxSearches, onSearch);
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  // 上限を超えて検索を依頼し続ける場合に備え、往復の回数にも上限を設ける
  for (let round = 0; round < maxSearches + 3; round++) {
    const res = await chat(modelId, messages, inferenceConfig, true);
    const result = toConverseResult(res);
    logConverse(modelId, result);
    const message = res.choices?.[0]?.message;
    const calls = message?.tool_calls ?? [];
    if (result.stopReason !== 'tool_use' || calls.length === 0) return textOf(result, modelId);

    // 考える過程など、モデルが返したものはそのまま返す(モデルによっては次の呼び出しで要る)
    messages.push(message!);
    for (const call of calls) {
      messages.push({ role: 'tool', tool_call_id: call.id, content: await answer(queryOf(call)) });
    }
  }
  throw new OutputFormatError('検索の依頼が続き、発言が出力されませんでした');
}

function queryOf(call: ToolCall): string {
  try {
    const args = JSON.parse(call.function.arguments || '{}') as { query?: unknown };
    return String(args.query ?? '').trim();
  } catch {
    return '';
  }
}
