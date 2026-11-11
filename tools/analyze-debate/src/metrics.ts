// 議論の指標の計算(AWSに触れない)。仕様: docs/03-engine/analysis.md「指標」
import type { Debate, DebaterRole, Judgment, Message } from '@agorawl/contract';

export interface ClaimScoreChanges {
  up: number;
  down: number;
  same: number;
}

export interface SideMetrics {
  role: DebaterRole;
  /** 自分の発言の数(作戦メモを持つ発言) */
  turns: number;
  /** 最初の発言(立論)の主張の数 */
  openingClaims: number;
  /** 途中で足した主張のID(最終の一覧のうち、最初の発言にないもの) */
  addedClaimIds: string[];
  /** 途中で足した主張のうち、内容に「相手」を含むもののID */
  addedClaimsMentioningOpponent: string[];
  finalClaims: number;
  scoreChanges: ClaimScoreChanges;
  /** 最終の主張の点数ごとの件数(点数 → 件数) */
  finalScoreDistribution: Record<number, number>;
  abandonedClaims: number;
  /** 自分の発言ごとの、守っている主張の数 */
  defendingByTurn: { turn: number; defending: number }[];
}

export interface DebateMetrics {
  debateId: string;
  theme: string;
  positions: Debate['positions'];
  turns: number;
  endReason: Debate['endReason'];
  concededBy: Debate['concededBy'];
  judgments: Judgment[];
  sides: Record<DebaterRole, SideMetrics | undefined>;
}

export const OPPONENT_WORD = '相手';

export function debateMetrics(debate: Debate, messages: Message[]): DebateMetrics {
  const sorted = [...messages].sort((a, b) => a.turn - b.turn);
  return {
    debateId: debate.debateId,
    theme: debate.theme,
    positions: debate.positions,
    turns: sorted.length,
    endReason: debate.endReason,
    concededBy: debate.concededBy,
    judgments: debate.verdict?.judgments ?? [],
    sides: { pro: sideMetrics('pro', sorted), con: sideMetrics('con', sorted) },
  };
}

/** 作戦メモを持つ発言がなければ undefined */
export function sideMetrics(role: DebaterRole, sortedMessages: Message[]): SideMetrics | undefined {
  const own = sortedMessages.filter((m) => m.role === role && m.notes);
  if (own.length === 0) return undefined;
  const first = own[0]!.notes!;
  const last = own[own.length - 1]!.notes!;

  const openingIds = new Set(first.claims.map((c) => c.id));
  const added = last.claims.filter((c) => !openingIds.has(c.id));

  const scoreChanges: ClaimScoreChanges = { up: 0, down: 0, same: 0 };
  for (let i = 1; i < own.length; i++) {
    const before = new Map(own[i - 1]!.notes!.claims.map((c) => [c.id, c.score]));
    for (const c of own[i]!.notes!.claims) {
      const prev = before.get(c.id);
      if (prev === undefined) continue;
      if (c.score > prev) scoreChanges.up++;
      else if (c.score < prev) scoreChanges.down++;
      else scoreChanges.same++;
    }
  }

  const finalScoreDistribution: Record<number, number> = {};
  for (const c of last.claims) finalScoreDistribution[c.score] = (finalScoreDistribution[c.score] ?? 0) + 1;

  return {
    role,
    turns: own.length,
    openingClaims: first.claims.length,
    addedClaimIds: added.map((c) => c.id),
    addedClaimsMentioningOpponent: added.filter((c) => c.text.includes(OPPONENT_WORD)).map((c) => c.id),
    finalClaims: last.claims.length,
    scoreChanges,
    finalScoreDistribution,
    abandonedClaims: last.claims.filter((c) => c.status === 'abandoned').length,
    defendingByTurn: own.map((m) => ({
      turn: m.turn,
      defending: m.notes!.claims.filter((c) => c.status === 'defending').length,
    })),
  };
}
