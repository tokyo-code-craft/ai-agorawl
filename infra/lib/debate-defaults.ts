// 議論の作成で選べないもの(先攻・後攻のモデルと審判)の既定値。
// docs/03-engine/README.md「動作確認用のモデルの組み合わせ」と同じ。HTTP APIのLambdaに環境変数で渡す(docs/04-app/README.md「HTTP API」)
import type { Judge, Participant } from '@agorawl/contract';

export const DEBATE_DEFAULTS: { participants: Participant[]; judges: Judge[] } = {
  participants: [
    { role: 'pro', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
    { role: 'con', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
  ],
  judges: [
    { modelId: 'openai.gpt-oss-120b-1:0' },
    { modelId: 'qwen.qwen3-235b-a22b-2507-v1:0' },
    { modelId: 'deepseek.v3.2' },
  ],
};
