import { describe, expect, it } from 'vitest';
import { isFirstExchangeTurn, isOpeningTurn, planTurn, remainingTurns } from '../src/turn-plan';

describe('planTurn', () => {
  it('N=7: 立論×2、攻防×4、総括', () => {
    const plans = [1, 2, 3, 4, 5, 6, 7].map((t) => planTurn(t, 7, false));
    expect(plans).toEqual([
      { role: 'pro', stage: 'opening' },
      { role: 'con', stage: 'opening' },
      { role: 'pro', stage: 'exchange' },
      { role: 'con', stage: 'exchange' },
      { role: 'pro', stage: 'exchange' },
      { role: 'con', stage: 'exchange' },
      { role: 'moderator', stage: 'summary' },
    ]);
  });

  it('投了・引き分けの後のターンは司会の総括', () => {
    expect(planTurn(5, 15, true)).toEqual({ role: 'moderator', stage: 'summary' });
  });

  it('N=5(最小): 立論×2、攻防×2、総括', () => {
    expect([1, 2, 3, 4, 5].map((t) => planTurn(t, 5, false).stage)).toEqual([
      'opening',
      'opening',
      'exchange',
      'exchange',
      'summary',
    ]);
  });

  it('先攻と後攻の攻める回数(攻防の回数)は同じ', () => {
    for (const n of [5, 7, 9, 19]) {
      const plans = Array.from({ length: n }, (_, i) => planTurn(i + 1, n, false));
      const exchanges = (r: string) => plans.filter((p) => p.role === r && p.stage === 'exchange').length;
      expect(exchanges('pro')).toBe((n - 1) / 2 - 1);
      expect(exchanges('con')).toBe((n - 1) / 2 - 1);
    }
  });

  it('先攻と後攻の発言回数は同じ', () => {
    for (const n of [5, 7, 9, 19]) {
      const roles = Array.from({ length: n }, (_, i) => planTurn(i + 1, n, false).role);
      expect(roles.filter((r) => r === 'pro').length).toBe(roles.filter((r) => r === 'con').length);
      expect(roles.filter((r) => r === 'moderator')).toEqual(['moderator']);
    }
  });

  it('範囲外のターンはエラー', () => {
    expect(() => planTurn(0, 5, false)).toThrow();
    expect(() => planTurn(6, 5, false)).toThrow();
    expect(() => planTurn(1.5, 5, false)).toThrow();
  });
});

describe('isOpeningTurn / isFirstExchangeTurn', () => {
  it('立論はターン1・2、自分の最初の攻防はターン3・4', () => {
    expect([1, 2, 3, 4, 5].map(isOpeningTurn)).toEqual([true, true, false, false, false]);
    expect([1, 2, 3, 4, 5].map(isFirstExchangeTurn)).toEqual([false, false, true, true, false]);
  });
});

describe('remainingTurns', () => {
  it('このターンを含めた残りの発言回数(N=15、各側7回)', () => {
    expect(remainingTurns(1, 15)).toBe(7);
    expect(remainingTurns(2, 15)).toBe(7);
    expect(remainingTurns(13, 15)).toBe(1);
    expect(remainingTurns(14, 15)).toBe(1);
    expect(remainingTurns(15, 15)).toBe(0);
  });
});
