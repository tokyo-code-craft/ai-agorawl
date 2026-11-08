// ターン番号から話者と段階を決める。仕様: docs/03-engine/README.md「ターンと段階・話者の対応」
import type { Role } from '@agorawl/contract';

export type Stage = 'opening' | 'rebuttal' | 'counter' | 'summary';

export const STAGE_LABELS: Record<Stage, string> = {
  opening: '立論',
  rebuttal: '反論',
  counter: '再反論',
  summary: '総括',
};

export interface TurnPlan {
  role: Role;
  stage: Stage;
}

export function planTurn(turn: number, maxTurns: number): TurnPlan {
  if (!Number.isInteger(turn) || turn < 1 || turn > maxTurns) {
    throw new Error(`turn が範囲外です: turn=${turn}, maxTurns=${maxTurns}`);
  }
  if (turn === maxTurns) return { role: 'moderator', stage: 'summary' };

  // 賛成と反対が交互に発言し、常に賛成が先(奇数ターンが賛成)
  const role: Role = turn % 2 === 1 ? 'pro' : 'con';
  if (turn <= 2) return { role, stage: 'opening' };
  if (turn <= 4) return { role, stage: 'rebuttal' };
  return { role, stage: 'counter' };
}
