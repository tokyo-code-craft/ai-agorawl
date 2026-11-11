# tools/

開発用CLI。本番スタックには含めない。

| ツール | 内容 |
|---|---|
| `analyze-debate/` | 保存済みの議論から、討論者の挙動の指標を出す(仕様: `docs/03-engine/analysis.md`)。`npm run analyze-debate -- <議論ID> [<議論ID> …]` |
| `start-debate/` | 動作確認用。Debatesに議論を1件登録し、エンジンを起動して、発言と作戦メモを順に表示する。`npm run start-debate -- "テーマ" "先攻の立場" "後攻の立場" [maxTurns(省略時11)]` |

- イラスト生成ツールは今後追加する(仕様: `docs/05-persona-illustration/README.md`)。
