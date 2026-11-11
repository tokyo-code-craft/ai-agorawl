import { describe, expect, it } from 'vitest';
import type { Claim, Debate, Message } from '@agorawl/contract';
import { debateMetrics, sideMetrics } from '../src/metrics';
import { formatReport } from '../src/format';

const claim = (id: string, score: number, text = `主張${id}`, status: Claim['status'] = 'defending'): Claim => ({
  id,
  text,
  score,
  status,
});

const message = (turn: number, role: Message['role'], claims?: Claim[]): Message => ({
  debateId: 'd1',
  turn,
  role,
  modelId: 'm',
  content: '本文',
  createdAt: '2026-11-11T00:00:00.000Z',
  ...(claims ? { notes: { claims, rebuttals: [] } } : {}),
});

const messages: Message[] = [
  message(1, 'pro', [claim('C1', 7), claim('C2', 6)]),
  message(2, 'con', [claim('C1', 8)]),
  message(3, 'pro', [claim('C1', 8), claim('C2', 5), claim('C3', 7, '相手の『…』という主張は誤りで、…')]),
  message(4, 'con', [claim('C1', 8), claim('C2', 9, '週休2日制は…')]),
  message(5, 'pro', [claim('C1', 8), claim('C2', 2, '主張C2', 'abandoned'), claim('C3', 7), claim('C4', 6, '相手は…')]),
  message(6, 'moderator'),
];

describe('sideMetrics', () => {
  it('主張の件数、途中で足した主張、「相手」を含む主張を数える', () => {
    const m = sideMetrics('pro', messages)!;
    expect(m.turns).toBe(3);
    expect(m.openingClaims).toBe(2);
    expect(m.addedClaimIds).toEqual(['C3', 'C4']);
    // C3 は最終の内容では「相手」を含まないが、C4 は含む(最終の一覧で判定する)
    expect(m.addedClaimsMentioningOpponent).toEqual(['C4']);
    expect(m.finalClaims).toBe(4);
  });

  it('点数の変化を、前回の自分の作戦メモと同じIDの主張どうしで数える', () => {
    // ターン3: C1 7→8(上げた)、C2 6→5(下げた)。ターン5: C1 8→8(同じ)、C2 5→2(下げた)、C3 7→7(同じ)
    expect(sideMetrics('pro', messages)!.scoreChanges).toEqual({ up: 1, down: 2, same: 2 });
    expect(sideMetrics('con', messages)!.scoreChanges).toEqual({ up: 0, down: 0, same: 1 });
  });

  it('最終の点数の分布、捨てた主張、守っている主張の推移を出す', () => {
    const m = sideMetrics('pro', messages)!;
    expect(m.finalScoreDistribution).toEqual({ 8: 1, 2: 1, 7: 1, 6: 1 });
    expect(m.abandonedClaims).toBe(1);
    expect(m.defendingByTurn).toEqual([
      { turn: 1, defending: 2 },
      { turn: 3, defending: 3 },
      { turn: 5, defending: 3 },
    ]);
  });

  it('作戦メモを持つ発言がなければ undefined', () => {
    expect(sideMetrics('con', [message(1, 'pro', [claim('C1', 7)])])).toBeUndefined();
  });
});

describe('debateMetrics と formatReport', () => {
  const debate: Debate = {
    debateId: 'd1',
    ownerId: 'u',
    theme: '週休は何日がよいか',
    positions: { pro: '週休3日制', con: '週休2日制' },
    status: 'done',
    participants: [],
    maxTurns: 5,
    createdAt: '2026-11-11T00:00:00.000Z',
    listKey: 'ALL',
    endReason: 'maxTurns',
    verdict: {
      judgments: [
        {
          modelId: 'j',
          pro: { scores: { logic: 7, evidence: 6, rebuttal: 7, response: 8 }, total: 28, reason: '…' },
          con: { scores: { logic: 6, evidence: 6, rebuttal: 6, response: 7 }, total: 25, reason: '…' },
          winner: 'pro',
          createdAt: '2026-11-11T00:00:00.000Z',
        },
      ],
    },
  };

  it('発言をターン順に並べ直して数え、2件の議論を横に並べて表示する', () => {
    const m = debateMetrics(debate, [...messages].reverse());
    expect(m.turns).toBe(6);
    expect(m.sides.pro?.openingClaims).toBe(2);

    const report = formatReport([m, m]);
    expect(report).toContain('|  | 議論1 | 議論2 |');
    expect(report).toContain('|  | 議論1 先攻 | 議論1 後攻 | 議論2 先攻 | 議論2 後攻 |');
    expect(report).toContain('先攻の勝ち: 先攻28(logic 7、evidence 6、rebuttal 7、response 8)');
    expect(report).toContain('| うち「相手」を含む | 1(C4) | 0 | 1(C4) | 0 |');
    expect(report).toContain('| 守っている主張の推移 | 2 3 3 | 1 2 | 2 3 3 | 1 2 |');
  });
});
