import { describe, expect, it } from 'vitest';
import type { Message } from '@agorawl/contract';
import { finalClaims, parseJudgeOutput } from '../src/judging';

const side = (logic: number, evidence: number, rebuttal: number, response: number) => ({
  scores: { logic, evidence, rebuttal, response },
  reason: '理由',
});

const NO_CLAIMS = { pro: [], con: [] };

describe('parseJudgeOutput', () => {
  it('合計を計算し、合計の高い側を勝者にする', () => {
    const j = parseJudgeOutput(JSON.stringify({ pro: side(7, 6, 8, 7), con: side(6, 7, 6, 5) }), 'm', 't', NO_CLAIMS);
    expect(j.pro.total).toBe(28);
    expect(j.con.total).toBe(24);
    expect(j.winner).toBe('pro');
    expect(j.modelId).toBe('m');
  });

  it('同点は引き分け。前置きやコードブロックの記号があっても読み、点数は丸める', () => {
    const json = JSON.stringify({ pro: side(5, 5, 5, 5.4), con: side(5, 5, 5, 5) });
    const j = parseJudgeOutput(`採点結果です。\n\`\`\`json\n${json}\n\`\`\``, 'm', 't', NO_CLAIMS);
    expect(j.pro.scores.response).toBe(5);
    expect(j.winner).toBe('draw');
  });

  it('形式の誤りは OutputFormatError', () => {
    const cases = [
      'JSONなし',
      '{壊れた',
      JSON.stringify({ pro: side(5, 5, 5, 5) }),
      JSON.stringify({ pro: side(5, 5, 5, 11), con: side(5, 5, 5, 5) }),
      JSON.stringify({ pro: { scores: { logic: 5 }, reason: 'x' }, con: side(5, 5, 5, 5) }),
      JSON.stringify({ pro: { ...side(5, 5, 5, 5), reason: '' }, con: side(5, 5, 5, 5) }),
    ];
    for (const c of cases) {
      expect(() => parseJudgeOutput(c, 'm', 't', NO_CLAIMS)).toThrow(expect.objectContaining({ name: 'OutputFormatError' }));
    }
  });

  describe('主張ごとの点数', () => {
    const ids = { pro: ['C1', 'C2'], con: ['C1'] };
    const base = { pro: side(7, 6, 8, 7), con: side(6, 7, 6, 5) };

    it('渡した主張の順に点数を取り出し、丸める。渡していないIDは無視し、同じIDは最初のものを使う', () => {
      const claims = {
        pro: [
          { id: 'C2', score: 2.6 },
          { id: 'C1', score: 8 },
          { id: 'C9', score: 5 },
          { id: 'C1', score: 1 },
        ],
        con: [{ id: 'C1', score: 4 }],
      };
      const j = parseJudgeOutput(JSON.stringify({ claims, ...base }), 'm', 't', ids);
      expect(j.pro.claims).toEqual([
        { id: 'C1', score: 8 },
        { id: 'C2', score: 3 },
      ]);
      expect(j.con.claims).toEqual([{ id: 'C1', score: 4 }]);
      // 主張の点数は合計に入れない
      expect(j.pro.total).toBe(28);
    });

    it('主張がない側は空の配列。claims がなくても、渡した主張がなければ読める', () => {
      const j = parseJudgeOutput(JSON.stringify(base), 'm', 't', NO_CLAIMS);
      expect(j.pro.claims).toEqual([]);
      expect(j.con.claims).toEqual([]);
    });

    it('渡した主張の点数が欠けている、または範囲外なら OutputFormatError', () => {
      const cases = [
        { ...base },
        { claims: { pro: [{ id: 'C1', score: 8 }], con: [{ id: 'C1', score: 4 }] }, ...base },
        { claims: { pro: [{ id: 'C1', score: 8 }, { id: 'C2', score: 11 }], con: [{ id: 'C1', score: 4 }] }, ...base },
        { claims: { pro: [{ id: 'C1', score: 8 }, { id: 'C2', score: 5 }], con: 'C1' }, ...base },
      ];
      for (const c of cases) {
        expect(() => parseJudgeOutput(JSON.stringify(c), 'm', 't', ids)).toThrow(
          expect.objectContaining({ name: 'OutputFormatError' }),
        );
      }
    });
  });
});

describe('finalClaims', () => {
  const message = (turn: number, role: Message['role'], ids?: string[]): Message => ({
    debateId: 'd',
    turn,
    role,
    modelId: 'm',
    content: '本文',
    createdAt: 't',
    ...(ids
      ? {
          notes: {
            claims: ids.map((id) => ({ id, text: `内容${id}`, score: 7, status: 'abandoned' as const })),
            rebuttals: [],
          },
        }
      : {}),
  });

  it('その側の最後の発言の作戦メモから、IDと内容だけを返す(点数と状態は渡さない)', () => {
    const messages = [message(3, 'pro', ['C1', 'C2']), message(1, 'pro', ['C1']), message(4, 'con', ['C1']), message(5, 'moderator')];
    expect(finalClaims(messages, 'pro')).toEqual([
      { id: 'C1', text: '内容C1' },
      { id: 'C2', text: '内容C2' },
    ]);
    expect(finalClaims(messages, 'con')).toEqual([{ id: 'C1', text: '内容C1' }]);
    expect(finalClaims([message(1, 'pro')], 'con')).toEqual([]);
  });
});
