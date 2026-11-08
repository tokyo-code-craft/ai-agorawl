import { describe, expect, it } from 'vitest';
import { planTurn } from '../src/turn-plan';

describe('planTurn', () => {
  it('N=7: 立論×2、反論×2、再反論×2、総括', () => {
    const plans = [1, 2, 3, 4, 5, 6, 7].map((t) => planTurn(t, 7));
    expect(plans).toEqual([
      { role: 'pro', stage: 'opening' },
      { role: 'con', stage: 'opening' },
      { role: 'pro', stage: 'rebuttal' },
      { role: 'con', stage: 'rebuttal' },
      { role: 'pro', stage: 'counter' },
      { role: 'con', stage: 'counter' },
      { role: 'moderator', stage: 'summary' },
    ]);
  });

  it('N=5: 再反論なし', () => {
    const stages = [1, 2, 3, 4, 5].map((t) => planTurn(t, 5).stage);
    expect(stages).toEqual(['opening', 'opening', 'rebuttal', 'rebuttal', 'summary']);
  });

  it('賛成と反対の発言回数は同じ', () => {
    for (const n of [5, 7, 9, 19]) {
      const roles = Array.from({ length: n }, (_, i) => planTurn(i + 1, n).role);
      expect(roles.filter((r) => r === 'pro').length).toBe(roles.filter((r) => r === 'con').length);
      expect(roles.filter((r) => r === 'moderator')).toEqual(['moderator']);
    }
  });

  it('範囲外のターンはエラー', () => {
    expect(() => planTurn(0, 5)).toThrow();
    expect(() => planTurn(6, 5)).toThrow();
    expect(() => planTurn(1.5, 5)).toThrow();
  });
});
