import { describe, expect, it } from 'vitest';
import { parseJudgeOutput } from '../src/judging';

const side = (logic: number, evidence: number, rebuttal: number, response: number) => ({
  scores: { logic, evidence, rebuttal, response },
  reason: '理由',
});

describe('parseJudgeOutput', () => {
  it('合計を計算し、合計の高い側を勝者にする', () => {
    const j = parseJudgeOutput(JSON.stringify({ pro: side(7, 6, 8, 7), con: side(6, 7, 6, 5) }), 'm', 't');
    expect(j.pro.total).toBe(28);
    expect(j.con.total).toBe(24);
    expect(j.winner).toBe('pro');
    expect(j.modelId).toBe('m');
  });

  it('同点は引き分け。前置きやコードブロックの記号があっても読み、点数は丸める', () => {
    const json = JSON.stringify({ pro: side(5, 5, 5, 5.4), con: side(5, 5, 5, 5) });
    const j = parseJudgeOutput(`採点結果です。\n\`\`\`json\n${json}\n\`\`\``, 'm', 't');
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
      expect(() => parseJudgeOutput(c, 'm', 't')).toThrow(expect.objectContaining({ name: 'OutputFormatError' }));
    }
  });
});
