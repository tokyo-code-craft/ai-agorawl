import { describe, expect, it } from 'vitest';
import type { Judgment, Message, SideJudgment } from '@agorawl/contract';
import { itemRows, judgeName, majorityText } from '../src/verdict';

const POSITIONS = { pro: '虎派', con: '熊派' };
const side = (total: number, extra: Partial<SideJudgment> = {}): SideJudgment => ({
  scores: { logic: 5, evidence: 5, rebuttal: 5, response: 5 },
  total,
  reason: '理由',
  ...extra,
});
const judgment = (modelId: string, winner: Judgment['winner'], pro = side(20), con = side(20)): Judgment => ({
  modelId,
  pro,
  con,
  winner,
  createdAt: 't',
});

describe('judgeName', () => {
  it('番号と表示用のモデル名。知らないモデルIDはそのまま', () => {
    expect(judgeName(0, 'openai.gpt-oss-120b-1:0')).toBe('審判1(OpenAI gpt-oss-120b)');
    expect(judgeName(2, 'deepseek.v3.2')).toBe('審判3(DeepSeek V3.2)');
    expect(judgeName(1, 'example.unknown-model')).toBe('審判2(example.unknown-model)');
  });
});

describe('majorityText', () => {
  it('多数決の勝者と、何人がその勝者を選んだか', () => {
    const v = { judgments: [judgment('a', 'draw'), judgment('b', 'con'), judgment('c', 'con')], winner: 'con' as const };
    expect(majorityText(v, POSITIONS)).toBe('熊派の勝ち(審判3人のうち2人)');
  });

  it('判定が分かれた引き分けと、過半数が引き分けを選んだ引き分けを分ける', () => {
    const split = { judgments: [judgment('a', 'pro'), judgment('b', 'con'), judgment('c', 'draw')], winner: 'draw' as const };
    expect(majorityText(split, POSITIONS)).toBe('引き分け(審判3人の判定が分かれた)');
    const draws = { judgments: [judgment('a', 'draw'), judgment('b', 'draw'), judgment('c', 'pro')], winner: 'draw' as const };
    expect(majorityText(draws, POSITIONS)).toBe('引き分け(審判3人のうち2人)');
  });

  it('多数決の勝者がない古い判定は、1人目の審判の勝者を出す', () => {
    expect(majorityText({ judgments: [judgment('a', 'pro')] }, POSITIONS)).toBe('虎派の勝ち');
    expect(majorityText({ judgments: [] }, POSITIONS)).toBe('');
  });
});

describe('itemRows', () => {
  const messages: Message[] = [
    {
      debateId: 'd',
      turn: 1,
      role: 'pro',
      modelId: 'm',
      content: '',
      createdAt: 't',
      notes: { claims: [{ id: 'C1', text: '古い主張', score: 9, status: 'defending' }], rebuttals: [] },
    },
    {
      debateId: 'd',
      turn: 3,
      role: 'pro',
      modelId: 'm',
      content: '',
      createdAt: 't',
      notes: {
        claims: [{ id: 'C1', text: '主張1', score: 7, status: 'abandoned' }],
        rebuttals: [
          { id: 'R1', target: '相手のC1', text: '反論1', score: 8, status: 'won' },
          { id: 'R2', target: '相手のC2', text: '最後に足した反論', score: 6, status: 'pursuing' },
        ],
      },
    },
  ];
  const judgments = [
    judgment('a', 'pro', side(20, { claims: [{ id: 'C1', score: 3 }], rebuttals: [{ id: 'R1', score: 9 }] })),
    judgment('b', 'pro', side(20, { claims: [{ id: 'C1', score: 6 }], rebuttals: [{ id: 'R1', score: 5 }] })),
  ];

  it('最後の作戦メモの項目ごとに、討論者の点数と審判ごとの点数を並べる。審判に渡していない項目は「-」', () => {
    expect(itemRows(messages, 'pro', judgments)).toEqual([
      { id: 'C1', kind: 'claim', text: '主張1', status: '捨てる', score: 7, judgeScores: [3, 6] },
      { id: 'R1', kind: 'rebuttal', text: '反論1', target: '相手のC1', status: '獲得', score: 8, judgeScores: [9, 5] },
      { id: 'R2', kind: 'rebuttal', text: '最後に足した反論', target: '相手のC2', status: '追及中', score: 6, judgeScores: ['-', '-'] },
    ]);
  });

  it('審判が項目ごとの点数を付けていない古い判定、作戦メモのない側は空', () => {
    expect(itemRows(messages, 'pro', [judgment('a', 'pro')])).toEqual([]);
    expect(itemRows(messages, 'con', judgments)).toEqual([]);
  });
});
