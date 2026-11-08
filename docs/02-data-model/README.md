# 02-data-model: テーブル設計と起動入力

正本は `contract/` の型定義。ここには意図を書く。

## テーブル

| テーブル | キー | 主な属性 | 備考 |
|---|---|---|---|
| Debates | PK: `debateId` | `ownerId`、`theme`、`status`(running / done / failed)、`participants`、`judges`、`maxTurns`、`createdAt`、`listKey` | 議論1件の設定と状態。エンジンが参照する設定の正本。GSIは `byCreatedAt` |
| Messages | PK: `debateId`、SK: `turn`(数値) | `role`、`modelId`、`content`、`createdAt` | Streams有効(NEW_IMAGE)。`turn` が表示順と重複排除のキー。GSIなし |
| Connections | PK: `connectionId` | `debateId`、`userId`、`ttl` | GSIは `byDebateId`。配信先の検索に使う |

## GSI

| テーブル | インデックス名 | PK | SK | 射影 | 用途 | 状態 |
|---|---|---|---|---|---|---|
| Debates | `byCreatedAt` | `listKey`(常に `"ALL"`) | `createdAt` | ALL | 議論の一覧(全件、新しい順) | 確定 |
| Connections | `byDebateId` | `debateId` | なし | KEYS_ONLY | 配信Lambdaが、議論を購読中の接続IDを検索する | 確定 |

- Messagesは「議論IDごとに `turn` 順」の取得だけなので、主キーで足りる。
- 議論の一覧は、作成者に関係なく全件を対象にする(→ `04-app`)。
- `byCreatedAt` は全件が1つのパーティションに集まる。本システムの書き込み量では問題にならない。
- GSIへの反映は結果整合性で、購読直後のごく短い間は配信Lambdaから接続が見えない場合がある。取り逃した発言は、「購読 → 履歴取得」の順序と `turn` の重複排除で補う。

## 識別子

| 項目 | 接続ID | 議論ID |
|---|---|---|
| 識別する対象 | WebSocket接続1本(ブラウザ1タブ分) | 議論1件 |
| 発行 | 接続時にAPI Gatewayが発行(AWS固有の概念) | テーマ投入時にシステムが発行(本システム独自) |
| 寿命 | 切断すると無効 | 保存されている限り残る |
| 用途 | 配信の宛先 | 発言・履歴のキー |

- 接続IDと議論IDは、購読時にConnectionsで紐付く。1つの議論IDに複数の接続IDが紐付き、複数の画面で同時に視聴できる。
- WebSocketのプロトコル自体に、接続ID・議論ID・購読の概念はない。

## 起動入力(エンジンへ)

| 項目 | 内容 | 状態 |
|---|---|---|
| 内容 | 議論ID(`debateId`)のみ | 確定 |
| 設定の取得 | エンジンは議論IDでDebatesを読み、議論の設定を取得する | 確定 |

```json
{ "debateId": "…" }
```

- HTTP APIは、議論の設定をDebatesに保存してから、議論IDだけを渡してエンジンを起動する。
- 設定の正本はDebatesの1か所のみ。起動入力と保存内容の食い違いは起こらない。

## 議論の設定(Debatesに保存)

| 項目 | 内容 | 状態 |
|---|---|---|
| `theme` | 議論のテーマ | 確定 |
| `maxTurns` | 最大ターン数。議論ごとに自由に設定できる | 確定 |
| `participants` | 役割ごとの参加者の配列。要素は `role`、`modelId`、`personaId` | 確定 |
| `participants[].role` | 役割(`pro` / `con` / `moderator`) | 確定 |
| `participants[].modelId` | BedrockのモデルID。コードに固定しない | 確定 |
| `participants[].personaId` | 人格の参照(→ `05-persona-illustration`)。人格定義は別に管理する | 確定 |
| `judges` | 審判の配列。要素は `modelId`。人数を設定で増減できる(→ `03-engine`) | 確定 |

```json
{
  "theme": "…",
  "maxTurns": 7,
  "participants": [
    { "role": "pro",       "modelId": "…", "personaId": "…" },
    { "role": "con",       "modelId": "…", "personaId": "…" },
    { "role": "moderator", "modelId": "…", "personaId": "…" }
  ],
  "judges": [ { "modelId": "…" } ]
}
```

- 開発初期は最低限の設定で動かして検証する。`personaId` と `judges` は項目として定義するが、初期の実装では使わない(省略可)。

## 判定結果(`verdict`)

| 項目 | 内容 | 状態 |
|---|---|---|
| 採用 | 審判の判定結果を `verdict` として構造化データで保存する(基準別スコア、理由、勝者) | 確定 |
| 保存先 | Debatesの属性とし、完了通知に載せる | 推奨 |

- 開発初期は `judges` を使わないため、`verdict` も生成されない。
- 詳細(下記の未決)は、判定機能を作るときに決める。

## 未決

- 各属性の型、`ttl` の値。
- 設定の検証ルール(`maxTurns` の上限・下限、テーマの最大文字数、モデルIDの形式)。
- `verdict` の詳細(判定機能を作るときに決める)
  - 保存先: Debatesの属性か、Messagesの判定ターンか。
  - 審判が複数いる場合の形: 審判ごとの結果の配列か、集約後の結果のみか。
  - スキーマ: 採点基準の定義、点数の範囲、引き分けを認めるか。
  - 判定中の `status`(`judging` などを追加するか)。
