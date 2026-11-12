import { describe, expect, it } from 'vitest';
import type { Debate, Message } from '@agorawl/contract';
import {
  BadRequestError,
  buildDebate,
  decodeCursor,
  encodeCursor,
  parseDefaults,
  parseLimit,
  toSummary,
  visibleMessages,
  withoutListKey,
} from '../src/logic';

const DEFAULTS = {
  participants: [
    { role: 'pro' as const, modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
    { role: 'con' as const, modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
  ],
  judges: [{ modelId: 'openai.gpt-oss-120b-1:0' }],
};
const CTX = { debateId: 'd1', ownerId: 'u1', now: '2026-11-12T00:00:00.000Z' };
const body = (v: unknown) => JSON.stringify(v);

describe('buildDebate', () => {
  it('既定値と合わせて、Debatesに保存する項目を作る。前後の空白は除く。maxTurns の省略時は10', () => {
    const d = buildDebate(body({ theme: ' 虎と熊 ', positions: { pro: ' 虎派', con: '熊派 ' } }), DEFAULTS, CTX);
    expect(d).toEqual({
      debateId: 'd1',
      ownerId: 'u1',
      theme: '虎と熊',
      positions: { pro: '虎派', con: '熊派' },
      status: 'running',
      participants: DEFAULTS.participants,
      judges: DEFAULTS.judges,
      maxTurns: 10,
      createdAt: '2026-11-12T00:00:00.000Z',
      listKey: 'ALL',
    });
    expect(buildDebate(body({ theme: 't', positions: { pro: 'a', con: 'b' }, maxTurns: 30 }), DEFAULTS, CTX).maxTurns).toBe(30);
  });

  it('検証の違反は、違反の一覧を持つ BadRequestError', () => {
    const cases = [
      { theme: '', positions: { pro: 'a', con: 'b' } },
      { theme: 't', positions: { pro: 'a', con: 'a' } },
      { theme: 't', positions: { pro: 'a', con: 'b' }, maxTurns: 11 },
      { theme: 't', positions: { pro: 'a', con: 'b' }, maxTurns: '10' },
      { theme: 't' },
    ];
    for (const c of cases) {
      try {
        buildDebate(body(c), DEFAULTS, CTX);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestError);
        expect((err as BadRequestError).errors.length).toBeGreaterThan(0);
      }
    }
  });

  it('JSONでない本文、オブジェクトでない本文は BadRequestError', () => {
    for (const b of [undefined, '{壊れた', '[]', '"文字列"', 'null']) {
      expect(() => buildDebate(b, DEFAULTS, CTX)).toThrow(BadRequestError);
    }
  });
});

describe('parseDefaults', () => {
  it('participants と judges の配列を持つJSONを読む', () => {
    expect(parseDefaults(JSON.stringify(DEFAULTS))).toEqual(DEFAULTS);
    expect(() => parseDefaults(undefined)).toThrow();
    expect(() => parseDefaults('{"participants":[]}')).toThrow();
  });
});

describe('parseLimit', () => {
  it('1〜50の整数。省略時は20', () => {
    expect(parseLimit(undefined)).toBe(20);
    expect(parseLimit('1')).toBe(1);
    expect(parseLimit('50')).toBe(50);
    for (const v of ['0', '51', '1.5', 'abc', '']) expect(() => parseLimit(v)).toThrow(BadRequestError);
  });
});

describe('encodeCursor / decodeCursor', () => {
  it('続きの位置を文字列にして戻せる。続きがなければ undefined', () => {
    const key = { debateId: 'd1', listKey: 'ALL', createdAt: '2026-11-12T00:00:00.000Z' };
    expect(decodeCursor(encodeCursor(key))).toEqual(key);
    expect(encodeCursor(undefined)).toBeUndefined();
    expect(decodeCursor(undefined)).toBeUndefined();
  });

  it('読めない cursor は BadRequestError', () => {
    for (const c of ['@@@', Buffer.from('[1]').toString('base64url'), Buffer.from('壊れた').toString('base64url')]) {
      expect(() => decodeCursor(c)).toThrow(BadRequestError);
    }
  });
});

const debate: Debate = {
  debateId: 'd1',
  ownerId: 'u1',
  theme: 't',
  positions: { pro: '虎派', con: '熊派' },
  status: 'done',
  participants: DEFAULTS.participants,
  judges: DEFAULTS.judges,
  maxTurns: 10,
  createdAt: '2026-11-12T00:00:00.000Z',
  listKey: 'ALL',
  endReason: 'maxTurns',
  verdict: { judgments: [], winner: 'con' },
};

describe('toSummary / withoutListKey', () => {
  it('一覧の1件は、判定の詳細を含めず、多数決の勝者だけを持つ', () => {
    expect(toSummary(debate)).toEqual({
      debateId: 'd1',
      theme: 't',
      positions: { pro: '虎派', con: '熊派' },
      status: 'done',
      maxTurns: 10,
      createdAt: '2026-11-12T00:00:00.000Z',
      endReason: 'maxTurns',
      winner: 'con',
    });
    const running = toSummary({ ...debate, status: 'running', endReason: undefined, verdict: undefined });
    expect(running).not.toHaveProperty('endReason');
    expect(running).not.toHaveProperty('winner');
  });

  it('議論の応答は listKey を持たない', () => {
    expect(withoutListKey(debate)).not.toHaveProperty('listKey');
    expect(withoutListKey(debate).verdict).toEqual(debate.verdict);
  });
});

describe('visibleMessages', () => {
  const m = (turn: number): Message => ({
    debateId: 'd1',
    turn,
    role: turn % 2 === 1 ? 'pro' : 'con',
    modelId: 'm',
    content: `発言${turn}`,
    createdAt: 't',
    notes: { claims: [], rebuttals: [] },
  });

  it('turn の順に並べる。議論が running の間は作戦メモを除く', () => {
    const running = visibleMessages([m(2), m(1)], 'running');
    expect(running.map((x) => x.turn)).toEqual([1, 2]);
    expect(running.every((x) => !('notes' in x))).toBe(true);
    expect(visibleMessages([m(2), m(1)], 'done').every((x) => x.notes)).toBe(true);
    expect(visibleMessages([m(1)], 'failed')[0]?.notes).toBeDefined();
  });
});
