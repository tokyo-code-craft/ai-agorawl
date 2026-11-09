import { describe, expect, it } from 'vitest';
import type { DebaterNotes } from '@agorawl/contract';
import { averageScores, parseDebaterOutput, rebuttalStatus, shouldConcede } from '../src/notes';

const notesJson = JSON.stringify({
  claims: [{ id: 'C1', text: '主張', score: 7.4, status: 'defending' }],
  rebuttals: [{ id: 'R1', target: '相手の主張', text: '反論', score: 8 }],
});

describe('parseDebaterOutput', () => {
  it('作戦メモと発言を取り出し、点数を丸め、反論の状態を付ける', () => {
    const r = parseDebaterOutput(`<notes>\n${notesJson}\n</notes>\n<speech>\n本文です\n</speech>`);
    expect(r.speech).toBe('本文です');
    expect(r.notes.claims[0]).toEqual({ id: 'C1', text: '主張', score: 7, status: 'defending' });
    expect(r.notes.rebuttals[0]?.status).toBe('won');
  });

  it('コードブロックの記号を取り除き、閉じタグのない本文も読む', () => {
    const r = parseDebaterOutput(`<notes>\n\`\`\`json\n${notesJson}\n\`\`\`\n</notes>\n<speech>本文`);
    expect(r.speech).toBe('本文');
  });

  it('形式の誤りは OutputFormatError', () => {
    const cases = [
      '本文だけ',
      `<notes>${notesJson}</notes>`,
      '<notes>{壊れたJSON</notes><speech>本文</speech>',
      '<notes>{"claims":[],"rebuttals":[]}</notes><speech>本文</speech>',
      '<notes>{"claims":[{"id":"C1","text":"x","score":11,"status":"defending"}],"rebuttals":[]}</notes><speech>本文</speech>',
      '<notes>{"claims":[{"id":"C1","text":"x","score":5,"status":"maybe"}],"rebuttals":[]}</notes><speech>本文</speech>',
    ];
    for (const c of cases) {
      expect(() => parseDebaterOutput(c)).toThrow(expect.objectContaining({ name: 'OutputFormatError' }));
    }
  });
});

describe('rebuttalStatus', () => {
  it('8以上は獲得、3以下は断念、その間は追及中', () => {
    expect([0, 3, 4, 7, 8, 10].map(rebuttalStatus)).toEqual([
      'dropped',
      'dropped',
      'pursuing',
      'pursuing',
      'won',
      'won',
    ]);
  });
});

describe('投了の判定', () => {
  const notes = (claims: [number, boolean][], rebuttals: number[]): DebaterNotes => ({
    claims: claims.map(([score, abandoned], i) => ({
      id: `C${i + 1}`,
      text: 'x',
      score,
      status: abandoned ? 'abandoned' : 'defending',
    })),
    rebuttals: rebuttals.map((score, i) => ({
      id: `R${i + 1}`,
      target: 'y',
      text: 'z',
      score,
      status: rebuttalStatus(score),
    })),
  });

  it('捨てた主張は0点、反論がなければ0点として平均する', () => {
    expect(averageScores(notes([[6, false], [9, true]], []))).toEqual({ claims: 3, rebuttals: 0 });
  });

  it('主張と反論の平均がどちらも3以下なら投了', () => {
    expect(shouldConcede(notes([[3, false]], [3]))).toBe(true);
    expect(shouldConcede(notes([[3, false]], [4]))).toBe(false);
    expect(shouldConcede(notes([[4, false]], [2]))).toBe(false);
  });

  it('ターン1(反論なし)でも、主張が持ちこたえていれば投了しない', () => {
    expect(shouldConcede(notes([[7, false], [6, false]], []))).toBe(false);
  });
});
