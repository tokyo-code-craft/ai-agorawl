// Azure(Microsoft Foundry)のモデルに見た目を聞く。仕様: docs/05-persona-illustration/README.md「見た目をAIに聞く」
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

const AZURE_PREFIX = 'azure/';
/** 接続のキーのシークレット(`npm run put-azure-key` で入れる。エンジンと同じもの) */
const SECRET_NAME = 'agorawl/azure-foundry';
/** 考える過程も数に入るため、Bedrock のモデルに聞くときより多くする */
const MAX_TOKENS = 8000;

export function isAzureModel(modelId: string): boolean {
  return modelId.startsWith(AZURE_PREFIX);
}

/** 質問を1回送り、応答の文章を返す。region はシークレットを置いたリージョン */
export async function askAzure(modelId: string, question: string, region: string): Promise<{ raw: string; truncated: boolean }> {
  const secret = await new SecretsManagerClient({ region }).send(new GetSecretValueCommand({ SecretId: SECRET_NAME }));
  const { endpoint, apiKey } = JSON.parse(secret.SecretString ?? '{}') as { endpoint?: string; apiKey?: string };
  if (!endpoint || !apiKey) throw new Error(`シークレット ${SECRET_NAME} に endpoint と apiKey がありません`);
  const res = await fetch(`${endpoint.replace(/\/+$/, '')}/openai/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({
      model: modelId.slice(AZURE_PREFIX.length),
      messages: [{ role: 'user', content: question }],
      max_completion_tokens: MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(3 * 60 * 1000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Azure の呼び出しが ${res.status} を返しました: ${text.slice(0, 500)}`);
  const body = JSON.parse(text) as { choices?: { finish_reason?: string; message?: { content?: string | null } }[] };
  const choice = body.choices?.[0];
  return { raw: choice?.message?.content ?? '', truncated: choice?.finish_reason === 'length' };
}
