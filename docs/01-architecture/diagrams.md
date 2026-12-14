# 構成の図

AWS と Azure の構成を、見たいことごとに3枚の図にしたもの。言葉での仕様は [README.md](README.md) にある。

- 図は Mermaid で書く(GitHub の画面で図として表示される)。
- 構成(`infra/lib/`、`infra/azure/`)や処理の流れを変えたら、同じコミットで図も直す。
- アカウント ID、API の URL、ストレージの名前など、公開しないものは書かない。

## 1. 全体

ブラウザ、AWS、Azure のつながり。矢印は、呼び出す側から呼び出される側へ向く(点線は、DynamoDB Streams による変更の検知)。

```mermaid
flowchart TB
  browser["ブラウザ(SPA)"]

  subgraph aws["AWS(東京)"]
    cdn["CloudFront + S3<br/>SPA を配る"]
    cognito["Cognito + Lambda<br/>ログイン、ログインのロック"]
    http["API Gateway(HTTP) + Lambda<br/>議論の作成、一覧、履歴"]
    ws["API Gateway(WebSocket) + Lambda<br/>認証、接続・購読"]
    sfn["Step Functions<br/>議論の進行"]
    worker["Lambda<br/>発言生成、判定"]
    data[("DynamoDB<br/>Debates、Messages")]
    cast["Lambda<br/>配信"]
    sns["SNS<br/>管理者へのメール"]
    secret["Secrets Manager<br/>Azure の URL とキー"]
    bedrock["Amazon Bedrock<br/>討論者、審判、入力の確認、<br/>Web 検索(us-east-1)"]
  end

  subgraph azure["Azure"]
    foundry["Microsoft Foundry<br/>討論者(Kimi、DeepSeek)"]
  end

  browser --> cdn
  browser --> cognito
  browser --> http
  browser <--> ws
  cognito --> sns
  http --> sns
  http --> sfn
  http --> data
  http --> bedrock
  sfn --> worker
  worker --> data
  worker --> secret
  worker --> bedrock
  worker --> foundry
  data -. "Streams" .-> cast
  cast --> ws
```

- Azure に置くのは、モデルを呼ぶためのリソースだけ。議論の進行と保存は、すべて AWS で行う。
- どのモデルを使うかは、議論ごとの設定で決まる。モデル ID が `azure/` で始まれば Azure を、それ以外は Bedrock を呼ぶ。審判で選べるのは、今は Bedrock のモデルだけ(→ `04-app`「選べるモデル」)。
- 図を見やすくするため、次のものは省いた。
  - テーブル: LoginAttempts(ログインのロック)、DailyCreates(デモの1日の数)、Connections(WebSocket の接続と購読)
  - 配信に失敗した分を受ける SQS
  - Step Functions が議論の状態を Debates に書く線、API が Cognito を使う線(トークンの検証、アカウントの一覧)、購読のときに Debates を読む線
- Web 検索は、us-east-1 の Amazon Nova 2 Lite で行う。ほかの Bedrock のモデルにも、東京以外のリージョンで処理するものがある。Foundry のリソースは東京に置くが、デプロイは Global Standard なので、処理は世界のどこかのリージョンになることがある(→ `04-app`「選べるモデル」)。

## 2. 議論の流れ

議論を作ってから、判定が画面に届くまでの順番。

```mermaid
sequenceDiagram
  actor B as ブラウザ
  participant H as HTTP API<br/>(Lambda)
  participant W as WebSocket API<br/>(接続・購読、配信)
  participant D as DynamoDB
  participant S as Step Functions
  participant E as 発言生成・判定<br/>(Lambda)
  participant M as Bedrock / Azure

  B->>H: テーマ、立場、AI を送る
  H->>S: 実行中の議論がないか確かめる
  H->>M: 入力の内容を確かめる(Bedrock)
  H->>D: 議論を保存(デモは1日の数も数える)
  H->>S: 議論を開始
  Note over H: 管理者にメールで知らせる(SNS)
  H-->>B: 議論 ID を返す

  B->>W: 接続して、議論 ID を購読
  B->>H: 履歴を取得
  H-->>B: 議論とここまでの発言

  loop 1ターンずつ(最大ターン数、投了、引き分けまで)
    S->>E: 発言を生成
    E->>D: 議論とこれまでの発言を読む
    E->>M: 発言を作らせる(Web 検索は Nova 2 Lite)
    M-->>E: 発言
    E->>D: 発言を保存
    D-->>W: 追加を検知(Streams)
    W-->>B: 発言を送る
  end

  opt 最大ターン数で終わったとき
    S->>E: 判定
    E->>M: 審判3人に採点させる
    M-->>E: 点数と理由
    E->>D: 判定を保存
  end

  S->>D: 議論を終了にする
  D-->>W: 変更を検知(Streams)
  W-->>B: 議論の状態を送る
  B->>H: 全発言と判定を取り直す
  H-->>B: 作戦メモを含む全発言と判定
```

- エンジンは保存するだけで、配信には関わらない。配信は DynamoDB Streams から始まる。
- 失敗したときの流れは省いた(再試行しても失敗したら、議論を「失敗」にして終わる。審判のモデルが上限に届いたら、予備のモデルで採点する。→ `03-engine`)。

## 3. 作り方と管理

AWS は CDK、Azure は OpenTofu で作る。どちらも手元から、人が実行する。

### AWS(CDK のスタック)

矢印は、依存する側から依存される側へ向く。矢印の先のスタックを、先に作る。

```mermaid
flowchart LR
  web["Web<br/>SPA と config.json を置く"]
  api["Api<br/>HTTP API"]
  realtime["Realtime<br/>WebSocket API、配信"]
  engine["Engine<br/>Step Functions、発言生成、判定"]
  auth["Auth<br/>Cognito、ログインのロック"]
  data["Data<br/>Debates、Messages、Connections"]
  hosting["Hosting<br/>S3、CloudFront"]
  notify["Notify<br/>管理者への通知(SNS)"]
  budget["Budget<br/>費用の通知(月250ドル)"]

  web --> api
  web --> realtime
  web --> auth
  web --> hosting
  api --> engine
  api --> auth
  api --> data
  api --> hosting
  api --> notify
  realtime --> auth
  realtime --> data
  engine --> data
  auth --> hosting
  auth --> notify
```

- スタックの名前は、頭に `Agorawl` が付く(`AgorawlWeb` など)。
- Budget は、ほかのスタックと依存がない。管理者のメールアドレスを設定していないときは作らない。

### Azure(OpenTofu)と、AWS へのキーの受け渡し

```mermaid
flowchart TB
  subgraph local["手元"]
    boot["bootstrap.sh<br/>(最初の1回だけ)"]
    tofu["OpenTofu<br/>infra/azure/"]
    put["npm run put-azure-key"]
  end

  subgraph azure["Azure のサブスクリプション"]
    state["リソースグループ agorawl-tfstate<br/>状態のファイルのストレージ(暗号化)"]
    budget["予算(月125ドル分)<br/>20%ごとに管理者にメール"]
    foundry["リソースグループ agorawl<br/>Foundry のリソース agorawl-foundry<br/>デプロイ: Kimi-K3.1-Pro、DeepSeek-V4-Pro"]
  end

  subgraph aws["AWS"]
    secret["Secrets Manager<br/>agorawl/azure-foundry"]
  end

  boot -- "作る" --> state
  tofu -- "読み書き" --> state
  tofu -- "作る" --> budget
  tofu -- "作る" --> foundry
  put -- "キーを読む" --> foundry
  put -- "URL とキーを入れる" --> secret
```

- キーを作り直したら、`npm run put-azure-key` をもう一度実行する。
