# engine/

議論エンジンの発言生成Lambda(ターン→話者・段階の決定、プロンプトの組み立て、Bedrock呼び出し、条件付き保存)。
進行(Step Functions)の定義は `infra/lib/debate-definition.ts`。

- `src/generate-turn.ts`: Lambda本体(入出力は `{ debateId, turn }`)
- `src/turn-plan.ts`: ターンと段階・話者の対応
- `src/prompts.ts`: プロンプト
- `test/`: 単体テスト(`npm test`)
- 仕様: `docs/03-engine/README.md`、`docs/03-engine/prompts.md`
