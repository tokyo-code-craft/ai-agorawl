import { describe, expect, it } from 'vitest';
import type { Message } from '@agorawl/contract';
import { mergeMessages, reconnectDelay, speakerLabel, TURN_OPTIONS, winnerLabel } from '../src/logic';

const m = (turn: number, content = `発言${turn}`): Message => ({
  debateId: 'd1',
  turn,
  role: turn % 2 === 1 ? 'pro' : 'con',
  modelId: 'm',
  content,
  createdAt: 't',
});
const POSITIONS = { pro: '虎派', con: '熊派' };

describe('mergeMessages', () => {
  it('turn で重複を除き、turn の順に並べる。同じ turn は後から来たほうで置き換える', () => {
    const merged = mergeMessages([m(1), m(3)], [m(2), m(3, '取り直した発言3')]);
    expect(merged.map((x) => x.turn)).toEqual([1, 2, 3]);
    expect(merged[2]?.content).toBe('取り直した発言3');
    expect(mergeMessages([], [])).toEqual([]);
  });
});

describe('reconnectDelay', () => {
  it('1秒から倍に延ばし、最大30秒', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(reconnectDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  });
});

describe('TURN_OPTIONS', () => {
  it('4〜50の偶数', () => {
    expect(TURN_OPTIONS[0]).toBe(4);
    expect(TURN_OPTIONS.at(-1)).toBe(50);
    expect(TURN_OPTIONS.every((n) => n % 2 === 0)).toBe(true);
  });
});

describe('winnerLabel', () => {
  it('判定の多数決、投了、引き分けを立場の名前で表す', () => {
    expect(winnerLabel({ positions: POSITIONS, endReason: 'maxTurns', winner: 'con' })).toBe('熊派の勝ち');
    expect(winnerLabel({ positions: POSITIONS, endReason: 'maxTurns', winner: 'draw' })).toBe('引き分け');
    expect(winnerLabel({ positions: POSITIONS, endReason: 'conceded', concededBy: 'pro' })).toBe('熊派の勝ち(投了)');
    expect(winnerLabel({ positions: POSITIONS, endReason: 'exhausted' })).toBe('引き分け');
    expect(winnerLabel({ positions: POSITIONS })).toBe('');
  });
});

describe('speakerLabel', () => {
  it('先攻・後攻は立場の名前、それ以外(司会を廃止する前の議論)は「司会」', () => {
    expect(speakerLabel('pro', POSITIONS)).toBe('虎派');
    expect(speakerLabel('moderator', POSITIONS)).toBe('司会');
  });
});
