import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, buildUserMessage } from '../src/prompts';
import { planTurn } from '../src/turn-plan';

describe('buildSystemPrompt', () => {
  it('賛成側は立場とテーマを含む', () => {
    const p = buildSystemPrompt('pro', '猫は犬より優れている');
    expect(p).toContain('ディベートの賛成側の討論者');
    expect(p).toContain('テーマ:「猫は犬より優れている」');
    expect(p).toContain('400字程度');
  });

  it('司会は勝敗を判定しない', () => {
    const p = buildSystemPrompt('moderator', 'X');
    expect(p).toContain('中立な司会者');
    expect(p).toContain('勝敗は判定しない');
    expect(p).toContain('600字程度');
  });
});

describe('buildUserMessage', () => {
  const stageOf = (t: number) => planTurn(t, 7).stage;

  it('履歴がないときは「まだありません」', () => {
    const m = buildUserMessage({ history: [], turn: 1, stage: 'opening', stageOf });
    expect(m).toBe(
      [
        'これまでの発言:',
        '(まだありません)',
        '',
        'あなたの番です(ターン1、立論)。',
        '自分の立場の主張を、根拠とともに2〜3点示してください。',
      ].join('\n'),
    );
  });

  it('履歴は立場と段階のラベル付きで、モデル名を含まない', () => {
    const m = buildUserMessage({
      history: [
        { turn: 1, role: 'pro', content: '賛成の立論' },
        { turn: 2, role: 'con', content: '反対の立論' },
      ],
      turn: 3,
      stage: 'rebuttal',
      stageOf,
    });
    expect(m).toContain('[ターン1 賛成・立論] 賛成の立論');
    expect(m).toContain('[ターン2 反対・立論] 反対の立論');
    expect(m).toContain('あなたの番です(ターン3、反論)。');
    expect(m).not.toMatch(/anthropic|amazon|openai/);
  });
});
