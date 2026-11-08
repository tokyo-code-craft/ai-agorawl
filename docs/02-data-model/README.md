# 02-data-model: テーブル設計と起動入力

正本は `contract/` の型定義。ここには意図を書く。

## テーブル

| テーブル | キー | 主な属性 | 備考 |
|---|---|---|---|
| Debates | PK: `debateId` | `ownerId`、`theme`、`status`(running / done / failed)、`participants`、`maxTurns`、`createdAt` | 議論1件の設定と状態 |
| Messages | PK: `debateId`、SK: `turn`(数値) | `role`、`modelId`、`content`、`createdAt` | Streams有効(NEW_IMAGE)。`turn` が表示順と重複排除のキー |
| Connections | PK: `connectionId` | `debateId`、`userId`、`ttl` | `debateId` にGSI。配信先の検索に使う |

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

- 内容: 議論ID、テーマ、`participants`(役割とモデルの対応)、最大ターン数。
- `participants` は、役割ごとにモデルIDを持つ。モデルIDはコードに固定しない。

## 検討中(推奨、未確認)

| 項目 | 内容 |
|---|---|
| `participants` の `personaId` | 人格を参照する(→ `05-persona-illustration`)。人格定義は別に管理する |
| `judges` | 審判の設定(モデルの一覧)。人数を設定で増減できる(→ `03-engine`) |
| Debatesの `verdict` | 判定結果(基準別スコア、理由、勝者)を保存する |

## 未決

- 各属性の型、`ttl` の値、GSIの詳細。
- 起動入力のスキーマの確定(`contract/` に定義する)。
