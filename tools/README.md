# tools/

開発用CLI。本番スタックには含めない。

| ツール | 内容 |
|---|---|
| `analyze-debate/` | 保存済みの議論から、討論者の挙動の指標を出す(仕様: `docs/03-engine/analysis.md`)。`npm run analyze-debate -- <議論ID> [<議論ID> …]` |
| `call-api/` | 動作確認用。Cognitoのユーザーでトークンを得て、HTTP API(`docs/04-app/README.md`「HTTP API」)を呼び、応答を表示する。`watch <議論ID>` で、WebSocketで購読して届いたメッセージを表示する。`npm run call-api -- <list|get|create|watch|raw> …`。パスワードは環境変数 `AGORAWL_PASSWORD` で渡す(コミットしない) |
| `start-debate/` | 動作確認用。Debatesに議論を1件登録し、エンジンを起動して、発言と作戦メモを順に表示する。`npm run start-debate -- "テーマ" "先攻の立場" "後攻の立場" [maxTurns(省略時10)]` |

- イラスト生成ツールは今後追加する(仕様: `docs/05-persona-illustration/README.md`)。
