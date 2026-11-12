# 04-app: 起動・表示

## 構成要素

| 要素 | 役割 |
|---|---|
| HTTP API | 操作を受け付ける。議論の作成(テーマと2つの立場の投入)、一覧、履歴取得。Cognito JWTで認可(→「HTTP API」) |
| WebSocket API | 新しい発言をサーバーから即時に届ける。接続・購読・切断を管理 |
| 配信Lambda | Streamsのトリガーで起動し、購読中の接続へ送信 |
| SPA | 議論の経過をリアルタイムに表示する(S3 + CloudFront)。React + Vite + TypeScript で作り、`contract/` の型をそのまま使う |

- HTTP APIはサーバーからブラウザへ自発的に送れないため、配信にはWebSocketを使う。生成そのものにはどちらのAPIも関与しない。
- 議論の一覧は、作成者に関係なく全件を新しい順に返す(DebatesのGSI `byCreatedAt` → `02-data-model`)。

## 時系列(新規の議論)

| 順 | API | 起点 | 挙動 |
|---|---|---|---|
| 1 | WebSocket | ブラウザ | 接続。接続IDが発行されConnectionsに保存される |
| 2 | HTTP | ブラウザ | テーマと2つの立場の投入。議論IDが即座に返る |
| 3 | WebSocket | ブラウザ | 議論IDを購読する。接続IDに議論IDが紐付く |
| 4 | HTTP | ブラウザ | 履歴を取得する(直後は空) |
| 5 | なし | サーバー | Step Functionsが1ターンずつ生成し、Messagesに保存 |
| 6 | WebSocket | サーバー | 保存を検知した配信Lambdaが、購読中の接続へ送信 |
| 7 | WebSocket | サーバー | ターンごとに5〜6を繰り返し、終了時に完了通知を送る |
| 8 | WebSocket | ブラウザ | 切断で接続情報が削除される。再接続時は接続→購読→履歴取得をやり直す |

- 既存の議論を開く場合は、接続 → 購読 → 履歴取得の順。
- 購読より前に生成された発言は履歴取得で補い、重複は `turn` で排除する。
- 発言には、討論者の作戦メモ(`notes`)が含まれる(→ `02-data-model`)。作戦メモは、議論の終了後に開示する。議論中は表示しない(→ `03-engine`「作戦メモ」)。

## HTTP API

| メソッドとパス | 内容 |
|---|---|
| `POST /debates` | 議論を作成し、エンジンを起動する。議論IDを返す |
| `GET /debates` | 議論の一覧(全件、新しい順) |
| `GET /debates/{debateId}` | 議論1件と、その全発言 |

- すべての呼び出しに、Cognitoのアクセストークンを `Authorization: Bearer <トークン>` で付ける。API GatewayのJWTオーソライザーで検証し、トークンがない・誤っている場合は401を返す。
- 本文はJSON(UTF-8)。
- 時刻はISO 8601(UTC、ミリ秒まで)の文字列。

### `POST /debates`

リクエスト:

```json
{ "theme": "虎と熊は戦ったらどちらが強いか", "positions": { "pro": "虎派", "con": "熊派" }, "maxTurns": 10 }
```

| 項目 | 内容 |
|---|---|
| `theme`、`positions` | 必須。検証のルールは `02-data-model`「設定の検証ルール」 |
| `maxTurns` | 省略可。省略時は10 |
| 選べないもの | `participants`(先攻・後攻のモデル)と `judges`(審判)は、APIの既定値を使う。既定値は、`03-engine`「動作確認用のモデルの組み合わせ」と同じ組み合わせとし、ApiStackがLambdaの環境変数で渡す(コードに固定しない) |

処理:

1. 本文を読み、既定値と合わせて `validateDebateSettings`(`contract/`)で検証する。違反があれば400を返し、何も保存しない。
2. 議論IDを発行し(UUID v4)、Debatesに保存する。`ownerId` はトークンのユーザーID(`sub`)、`status` は `running`、`createdAt` は現在時刻、`listKey` は `"ALL"`。`theme` と立場の名前は、前後の空白を除いて保存する。
3. エンジン(Step Functions)を、起動入力 `{ "debateId": "…" }` で起動する(→ `02-data-model`「起動入力」)。起動に失敗したら、Debatesの `status` を `failed` にして500を返す。
4. 201で `{ "debateId": "…" }` を返す。

### `GET /debates`

| 項目 | 内容 |
|---|---|
| クエリ | `limit`(1〜50、省略時20)、`cursor`(前回の応答の `nextCursor`。省略時は最初から) |
| 応答 | `{ "items": [議論の要約…], "nextCursor": "…" }`。続きがなければ `nextCursor` を持たない |
| 議論の要約 | `debateId`、`theme`、`positions`、`status`、`maxTurns`、`createdAt`、`endReason`(あれば)、`concededBy`(あれば)、`winner`(判定の多数決の勝者。あれば) |
| 並び | `createdAt` の新しい順(GSI `byCreatedAt`) |

- `cursor` は、DynamoDBの続きの位置を文字列にしたもの。中身に意味を持たせず、そのまま次の呼び出しに渡す。正しく読めない `cursor` は400を返す。

### `GET /debates/{debateId}`

| 項目 | 内容 |
|---|---|
| 応答 | `{ "debate": 議論, "messages": [発言…] }` |
| 議論 | Debatesの項目(`listKey` を除く)。判定結果 `verdict` を含む |
| 発言 | Messagesの項目を `turn` の順に並べたもの |
| 作戦メモ | 議論の `status` が `running` の間は、発言から `notes` を除いて返す。作戦メモは議論の終了後に開示するため(→ `03-engine`「作戦メモ」) |
| ない場合 | 404 |

### エラーの形

| 状態 | 本文 |
|---|---|
| 400 | `{ "message": "…", "errors": ["…"] }`(`errors` は検証の違反の一覧。あれば) |
| 401 | API Gatewayが返す |
| 404 | `{ "message": "…" }` |
| 500 | `{ "message": "…" }`。内部の詳細は返さず、ログに残す |

### CORS

| 項目 | 内容 |
|---|---|
| 許可するオリジン | 開発用の `http://localhost:5173`(Viteの既定)と、SPAを配信するCloudFrontのドメイン(HostingStack) |
| 許可するヘッダー | `Authorization`、`Content-Type` |
| 許可するメソッド | `GET`、`POST` |

## WebSocket API

| 項目 | 内容 |
|---|---|
| 接続 | `wss://…/<ステージ>?token=<Cognitoのアクセストークン>`。ブラウザはハンドシェイクにヘッダーを付けられないため、クエリで渡す |
| 本文 | JSON(UTF-8)。ブラウザからは `action` で、サーバーからは `type` で種類を示す |
| 購読の数 | 1つの接続で購読できる議論は1件。別の議論を購読すると置き換える |

### ルート(ブラウザ → サーバー)

| ルート | 本文 | 処理 |
|---|---|---|
| `$connect` | なし | クエリの `token` を、Lambdaのオーソライザーで検証する(→「認証」)。通ったら、Connectionsに接続ID・ユーザーID(`sub`)・`ttl` を保存する |
| `subscribe` | `{ "action": "subscribe", "debateId": "…" }` | 議論が存在すれば、接続に議論IDを紐付け、`subscribed` を返す。存在しなければ `error` を返す |
| `ping` | `{ "action": "ping" }` | 何もしない。無通信で10分たつと切断されるのを防ぐため、ブラウザが5分ごとに送る |
| `$disconnect` | なし | Connectionsから接続を消す |
| `$default` | ほかの本文 | `error` を返す(`action` が誤っている、本文がJSONでない、など) |

### 配信するメッセージ(サーバー → ブラウザ)

| `type` | 本文 | いつ |
|---|---|---|
| `subscribed` | `{ "type": "subscribed", "debateId": "…" }` | `subscribe` が通ったとき |
| `message` | `{ "type": "message", "message": 発言 }` | Messagesに発言が保存されたとき(→ `01-architecture`「DynamoDB Streams」) |
| `debate` | `{ "type": "debate", "debate": 議論 }` | Debatesの項目が変わったとき(終了、判定の保存など) |
| `error` | `{ "type": "error", "message": "…" }` | 本文が読めない、`action` が誤っている、議論がない、など |

- `message` の発言は、作戦メモ(`notes`)を除いて送る。発言が保存されるのは議論の進行中だけで、作戦メモは議論の終了後に開示するため(→ `03-engine`「作戦メモ」)。
- `debate` の議論は、`GET /debates/{debateId}` の `debate` と同じ形(`listKey` を除く。判定結果 `verdict` を含む)。
- 画面は、`status` が `running` 以外の `debate` を受け取ったら、`GET /debates/{debateId}` を取り直して、作戦メモを含む全発言を得る。

### 再接続(画面で行う)

- 切断されたら、間隔を1秒、2秒、4秒…と倍に延ばして(最大30秒)つなぎ直す。つながったら、間隔を1秒に戻す。
- つなぎ直したら、「接続 → 購読 → 履歴取得」をやり直し、重複は `turn` で除く(→「時系列」)。
- 接続の最大寿命(2時間)で切れた場合も、同じようにつなぎ直す。

## 認証

- Cognito(セルフサインアップ無効、ユーザーは手動作成)をHTTP APIとWebSocket APIの両方に適用する。
- WebSocketはトークンをクエリ文字列で渡し、`$connect` のLambdaオーソライザーで検証する。

| 項目 | 内容 |
|---|---|
| サインイン | メールアドレスとパスワード |
| ログイン画面 | Cognitoのマネージドログイン画面。SPAは自前のログイン画面を持たず、パスワードを扱わない |
| 方式 | OAuth 2.0 の認可コードと PKCE。アプリクライアントはクライアントシークレットを持たない |
| スコープ | `openid`、`email`、`profile` |
| コールバックとサインアウトのURL | 開発用の `http://localhost:5173/` と、CloudFrontのドメイン(HostingStack。`https://<ドメイン>/`) |
| ドメイン | Cognitoのドメイン(接頭辞は `agorawl-<AWSアカウントID>`。リージョン内で重複しないようにする) |
| ユーザーの作成 | 管理者がAWS CLIで作る(`aws cognito-idp admin-create-user` など) |
| WebSocketのオーソライザー | `$connect` のLambdaオーソライザーが、アクセストークンをCognitoの公開鍵(JWKS)で検証する。署名、期限、`token_use` が `access`、`client_id` がアプリクライアントのIDであることを確かめる。通らなければ接続を拒む |
| 動作確認用のトークン | 画面なしで確かめるため、アプリクライアントで管理者用のパスワード認証(`ADMIN_USER_PASSWORD_AUTH`)も許可する。AWSの認証情報を持つ人だけが使える。動作確認用CLI(`tools/call-api`)が使う |
| SPAのログインの処理 | ライブラリ `oidc-client-ts` を使う(認可コードとPKCE、トークンの保管と更新)。セキュリティに関わる部分を自前で書かない |

## 画面(SPA)

`app/web/`。React + Vite + TypeScript。画面の切り替えは `react-router`。

### 画面の一覧

| 画面 | パス | 内容 |
|---|---|---|
| 議論の一覧 | `/` | 新しい順(`GET /debates`)。1件ごとに、テーマ、2つの立場、状態(議論中・終了・失敗)、勝者(判定があれば)、作成日時。下まで読むと続きを読む(`nextCursor`)。議論の作成への入口を置く |
| 議論の作成 | `/new` | テーマ、先攻の立場、後攻の立場、ターン数(4〜50の偶数から選ぶ。既定は10)を入れて作る(`POST /debates`)。検証の違反は、APIの `errors` をそのまま見せる。作ったら、その議論の画面へ移る |
| 議論の画面 | `/debates/{debateId}` | 発言をターン順に並べる(→「議論の画面」) |
| ログイン後の戻り先 | `/`(コールバック) | Cognitoから戻ったら、トークンを受け取り、ログインの前に開いていた画面へ戻る |

- ログインしていなければ、どの画面からもCognitoのログイン画面へ移る。自前のログイン画面は持たない(→「認証」)。
- 画面の右上に、ログイン中のユーザーのメールアドレスとサインアウトを置く。
- アクセストークンは `oidc-client-ts` が保管し、期限が近づいたら更新する。HTTP APIの `Authorization` とWebSocketのクエリ `token` に、同じアクセストークンを使う。

### 議論の画面

| 項目 | 内容 |
|---|---|
| 見出し | テーマ、先攻と後攻の立場の名前、状態(議論中・終了・失敗)、ターン数 |
| 発言の並べ方 | チャットのような形。先攻の発言は左、後攻の発言は右に並べ、色を分ける。発言ごとに、ターン、立場の名前、本文、引用した資料の番号。投了・引き分けの発言には印を付ける |
| 届いた発言 | WebSocketで届いた発言(`message`)を下に足す。`turn` で重複を除き、`turn` の順に並べる |
| 進行中 | 「議論中」と、次の発言を待っていることを表示する |
| 終了 | `status` が `running` 以外の `debate` を受け取ったら、`GET /debates/{debateId}` を取り直す(作戦メモを含む全発言と判定を得る)。終了理由と、判定の多数決の勝者を出す |
| 人格のイラスト | 発言の横に、あとで置けるアイコンの場所を空けておく(→ `05-persona-illustration`) |

- 開いたときは「接続 → 購読 → 履歴取得」の順に行う(→「時系列」)。切断されたら、再接続の方式(→「WebSocket API」)でつなぎ直す。5分ごとに `ping` を送る。
- 判定の詳細(審判ごとの判定と理由、項目ごとの点数)と、終了後の作戦メモの表示は、この画面に足す(段階4。#38)。

### 見た目

- 簡素で読みやすい見た目にする。色は、先攻と後攻で2色に分ける。
- スマートフォンの幅でも崩れないようにする。
- CSSはライブラリを使わずに書く(部品が少なく、依存を増やさないため)。

### 設定(`config.json`)

SPAは、起動時に `/config.json` を読んで、つなぎ先を知る。WebStackがデプロイのときに作って、SPAと一緒に置く。ビルドを環境ごとにやり直さずに済むようにするため。

```json
{
  "apiUrl": "https://….execute-api.ap-northeast-1.amazonaws.com",
  "webSocketUrl": "wss://….execute-api.ap-northeast-1.amazonaws.com/prod",
  "cognito": { "authority": "https://cognito-idp.ap-northeast-1.amazonaws.com/<ユーザープールID>", "domain": "https://agorawl-….auth.ap-northeast-1.amazoncognito.com", "clientId": "…" }
}
```

- 開発用(`npm run dev`、`http://localhost:5173`)では、`app/web/public/config.json` を手元で作って使う(コミットしない)。
- ログイン後の戻り先とサインアウト後の戻り先は、開いているページのオリジン(`https://<CloudFrontのドメイン>/` か `http://localhost:5173/`)とする。

### 配信(CloudFront)

| 項目 | 内容 |
|---|---|
| S3 | 非公開。CloudFrontだけが読める(オリジンアクセスコントロール) |
| 既定のページ | `index.html` |
| SPAのパス | S3にないパス(`/debates/…` など)は、`index.html` を返す(画面の切り替えはSPAが行う) |
| キャッシュ | `index.html` と `config.json` はキャッシュさせない(デプロイの後すぐに新しい版を使うため)。ビルドで名前にハッシュの付くファイルは、長くキャッシュさせる |
| HTTPS | CloudFrontの既定のドメイン(`….cloudfront.net`)と証明書を使う。独自のドメインは使わない |

## 検討事項(未決)

- 人格のイラストの表示。
- ログイン不要の閲覧専用ページ(保存済みの議論の公開)。
- 公開時の利用上限、テーマ入力の制限。
