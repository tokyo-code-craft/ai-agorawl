// ターン番号から話者と段階を決める。仕様: docs/03-engine/README.md「ターンと段階・話者の対応」
import type { DebaterRole, Role } from '@agorawl/contract';

/** 生成前に決まる段階。投了(concession)は生成後の判定で決まる */
export type Stage = 'opening' | 'exchange' | 'summary';

export const STAGE_LABELS: Record<Stage | 'concession', string> = {
  opening: '立論',
  exchange: '攻防',
  concession: '投了',
  summary: '総括',
};

/** 立論のターン数(ターン1が先攻、ターン2が後攻)。立論では相手の発言と資料を見せない */
export const OPENING_TURNS = 2;

/** 立論のターンか */
export function isOpeningTurn(turn: number): boolean {
  return turn <= OPENING_TURNS;
}

/** 自分の最初の攻防のターンか(ターン3が先攻、ターン4が後攻) */
export function isFirstExchangeTurn(turn: number): boolean {
  return turn > OPENING_TURNS && turn <= OPENING_TURNS + 2;
}

export interface TurnPlan {
  role: Role;
  stage: Stage;
}

/**
 * @param endedBefore これより前のターンで投了・引き分けがあったか
 */
export function planTurn(turn: number, maxTurns: number, endedBefore: boolean): TurnPlan {
  if (!Number.isInteger(turn) || turn < 1 || turn > maxTurns) {
    throw new Error(`turn が範囲外です: turn=${turn}, maxTurns=${maxTurns}`);
  }
  if (endedBefore || turn === maxTurns) return { role: 'moderator', stage: 'summary' };

  // 先攻と後攻が交互に発言し、常に先攻が先(奇数ターンが先攻)
  const role: DebaterRole = turn % 2 === 1 ? 'pro' : 'con';
  return { role, stage: isOpeningTurn(turn) ? 'opening' : 'exchange' };
}

/** このターンを含めた、その発言者の残りの発言回数(ターン N−1 まで) */
export function remainingTurns(turn: number, maxTurns: number): number {
  const lastDebaterTurn = maxTurns - 1;
  if (turn > lastDebaterTurn) return 0;
  return Math.floor((lastDebaterTurn - turn) / 2) + 1;
}
