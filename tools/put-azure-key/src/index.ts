// 開発用CLI: Azure(Microsoft Foundry)の呼び出し先の URL とキーを、AWS の Secrets Manager に入れる。
// シークレットがなければ作り、あれば値を書き換える。キーは画面に出さない。
// 使い方: az login と AWS の認証をしたうえで、npm run put-azure-key
// 仕様: docs/01-architecture/README.md「AWS からの呼び出し」。本番スタックには含めない
import { execFileSync } from 'node:child_process';
import {
  CreateSecretCommand,
  PutSecretValueCommand,
  ResourceNotFoundException,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

// infra/lib/engine-stack.ts の AZURE_SECRET_NAME と同じ
const SECRET_NAME = 'agorawl/azure-foundry';
// infra/azure/main.tf のリソースグループと Foundry のリソース
const RESOURCE_GROUP = 'agorawl';
const ACCOUNT_NAME = 'agorawl-foundry';

function az(args: string[]): string {
  // Windows では az が az.cmd のため、シェルを通して呼ぶ
  return execFileSync('az', args, { encoding: 'utf8', shell: process.platform === 'win32' }).trim();
}

async function main() {
  const account = ['-g', RESOURCE_GROUP, '-n', ACCOUNT_NAME];
  const subdomain = az(['cognitiveservices', 'account', 'show', ...account, '--query', 'properties.customSubDomainName', '-o', 'tsv']);
  if (!subdomain) throw new Error(`${ACCOUNT_NAME} の名前(customSubDomainName)が読めません`);
  const apiKey = az(['cognitiveservices', 'account', 'keys', 'list', ...account, '--query', 'key1', '-o', 'tsv']);
  if (!apiKey) throw new Error(`${ACCOUNT_NAME} のキーが読めません`);

  // どの提供元のモデルも呼べる URL(docs/01-architecture/README.md「AWS からの呼び出し」)
  const endpoint = `https://${subdomain}.services.ai.azure.com`;
  const SecretString = JSON.stringify({ endpoint, apiKey });

  const sm = new SecretsManagerClient({});
  try {
    await sm.send(new PutSecretValueCommand({ SecretId: SECRET_NAME, SecretString }));
    console.log(`書き換えました: ${SECRET_NAME}(呼び出し先 ${endpoint})`);
  } catch (err) {
    if (!(err instanceof ResourceNotFoundException)) throw err;
    await sm.send(
      new CreateSecretCommand({
        Name: SECRET_NAME,
        Description: 'Azure(Microsoft Foundry)の呼び出し先の URL とキー。npm run put-azure-key で入れる',
        SecretString,
      }),
    );
    console.log(`作りました: ${SECRET_NAME}(呼び出し先 ${endpoint})`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
