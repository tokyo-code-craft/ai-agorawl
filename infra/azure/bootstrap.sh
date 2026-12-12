#!/usr/bin/env bash
# Azure 側の状態のファイル(OpenTofu)を置くストレージを作る。最初の1回だけ実行する。
# 何度実行しても、あるものはそのまま使う。
# 仕様: docs/01-architecture/README.md「Azure の構成」
#
# 使い方(リポジトリのルートで。先に az login しておく):
#   bash infra/azure/bootstrap.sh
#
# infra/local.json に次の値を書き足す(コミットしない)。
#   azureSubscriptionId  : 今 az login しているサブスクリプションの ID
#   azureStateStorage    : 作ったストレージアカウントの名前
#   azureStatePassphrase : 状態のファイルの暗号化の合言葉(ないときだけ作る)
set -euo pipefail
# Windows の Git Bash が「/subscriptions/…」の引数をファイルのパスに書き換えないようにする
export MSYS_NO_PATHCONV=1

LOCAL_JSON="infra/local.json"
LOCATION="japaneast"
RESOURCE_GROUP="agorawl-tfstate"
CONTAINER="tfstate"

if [ ! -f "$LOCAL_JSON" ]; then
  echo "$LOCAL_JSON がありません。adminEmail を書いて作ってください" >&2
  exit 1
fi

# local.json の値を読む(ないときは空)
read_local() {
  node -e "const j=require('./$LOCAL_JSON'); process.stdout.write(String(j['$1'] ?? ''))"
}

# local.json に値を書き足す(ほかの値はそのまま)
write_local() {
  KEY="$1" VALUE="$2" node -e "
    const fs = require('fs');
    const j = JSON.parse(fs.readFileSync('$LOCAL_JSON', 'utf8'));
    j[process.env.KEY] = process.env.VALUE;
    fs.writeFileSync('$LOCAL_JSON', JSON.stringify(j, null, 2) + '\n');
  "
}

SUBSCRIPTION_ID="$(az account show --query id -o tsv)"
SAVED_SUBSCRIPTION_ID="$(read_local azureSubscriptionId)"
if [ -n "$SAVED_SUBSCRIPTION_ID" ] && [ "$SAVED_SUBSCRIPTION_ID" != "$SUBSCRIPTION_ID" ]; then
  echo "az login しているサブスクリプションが、$LOCAL_JSON の azureSubscriptionId と違います" >&2
  exit 1
fi
write_local azureSubscriptionId "$SUBSCRIPTION_ID"

STORAGE="$(read_local azureStateStorage)"
if [ -z "$STORAGE" ]; then
  # ストレージアカウントの名前は世界で1つだけ。小文字と数字の3〜24文字
  STORAGE="agorawltfstate$(node -e "process.stdout.write(require('crypto').randomBytes(4).toString('hex'))")"
fi

# 新しいサブスクリプションでは、使うサービス(リソースプロバイダー)の登録が要る。
# 登録していないと、作るときに SubscriptionNotFound で断られる
echo "使うサービスを、サブスクリプションに登録します(数分かかることがあります)"
for NS in Microsoft.Storage Microsoft.CognitiveServices Microsoft.Consumption; do
  az provider register --namespace "$NS" --wait --output none
done

echo "リソースグループ $RESOURCE_GROUP を作ります"
az group create --name "$RESOURCE_GROUP" --location "$LOCATION" --output none

echo "ストレージアカウントを作ります"
# 共有キーでのアクセスと公開のアクセスを許さず、Entra ID(az login)でだけ読み書きする
az storage account create \
  --name "$STORAGE" \
  --resource-group "$RESOURCE_GROUP" \
  --location "$LOCATION" \
  --sku Standard_LRS \
  --kind StorageV2 \
  --min-tls-version TLS1_2 \
  --allow-blob-public-access false \
  --allow-shared-key-access false \
  --output none
write_local azureStateStorage "$STORAGE"

# 状態のファイルを上書きしても、前の版に戻せるようにする
az storage account blob-service-properties update \
  --account-name "$STORAGE" \
  --resource-group "$RESOURCE_GROUP" \
  --enable-versioning true \
  --output none

echo "ログインしているユーザーに、ストレージの読み書きの権限を付けます"
USER_ID="$(az ad signed-in-user show --query id -o tsv)"
STORAGE_ID="$(az storage account show --name "$STORAGE" --resource-group "$RESOURCE_GROUP" --query id -o tsv)"
az role assignment create \
  --assignee-object-id "$USER_ID" \
  --assignee-principal-type User \
  --role "Storage Blob Data Contributor" \
  --scope "$STORAGE_ID" \
  --output none

echo "コンテナ $CONTAINER を作ります(権限が届くまで、失敗したら少し待って試し直します)"
for i in 1 2 3 4 5 6; do
  if az storage container create --name "$CONTAINER" --account-name "$STORAGE" --auth-mode login --output none 2>/dev/null; then
    break
  fi
  if [ "$i" = 6 ]; then
    echo "コンテナを作れませんでした。数分おいて、もう一度実行してください" >&2
    exit 1
  fi
  sleep 20
done

if [ -z "$(read_local azureStatePassphrase)" ]; then
  # OpenTofu の暗号化(pbkdf2)の合言葉。16文字以上が要る
  write_local azureStatePassphrase "$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))")"
  echo "暗号化の合言葉を $LOCAL_JSON の azureStatePassphrase に作りました。なくすと状態のファイルを読めなくなるので、パスワードの管理のアプリなどにも控えてください"
fi

echo "終わりました"
