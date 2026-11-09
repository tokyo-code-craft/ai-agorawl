import { describe, expect, it } from 'vitest';
import { validateDebateSettings, type Participant } from '@agorawl/contract';

const participants: Participant[] = [
  { role: 'pro', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
  { role: 'con', modelId: 'jp.amazon.nova-2-lite-v1:0' },
  { role: 'moderator', modelId: 'openai.gpt-oss-120b-1:0' },
];

describe('validateDebateSettings', () => {
  it('妥当な設定はエラーなし', () => {
    expect(validateDebateSettings({ theme: 'テーマ', maxTurns: 7, participants })).toEqual([]);
  });

  it('maxTurns は5〜51の奇数のみ', () => {
    for (const ok of [5, 7, 19, 31, 51]) {
      expect(validateDebateSettings({ theme: 't', maxTurns: ok, participants })).toEqual([]);
    }
    for (const ng of [3, 4, 6, 30, 52, 53, 7.5]) {
      expect(validateDebateSettings({ theme: 't', maxTurns: ng, participants })).toHaveLength(1);
    }
  });

  it('テーマは空白を除いて1〜200文字', () => {
    expect(validateDebateSettings({ theme: '   ', maxTurns: 5, participants })).toHaveLength(1);
    expect(validateDebateSettings({ theme: 'あ'.repeat(201), maxTurns: 5, participants })).toHaveLength(1);
  });

  it('賛否が同じモデルでもよい', () => {
    const same = participants.map((p) => (p.role === 'con' ? { ...p, modelId: participants[0]!.modelId } : p));
    expect(validateDebateSettings({ theme: 't', maxTurns: 5, participants: same })).toEqual([]);
  });

  it('審判は賛否と異なるモデル', () => {
    const judges = [{ modelId: participants[2]!.modelId }];
    expect(validateDebateSettings({ theme: 't', maxTurns: 5, participants, judges })).toEqual([]);
    const same = [{ modelId: participants[0]!.modelId }];
    expect(validateDebateSettings({ theme: 't', maxTurns: 5, participants, judges: same })).toHaveLength(1);
  });

  it('役割が欠けているとエラー', () => {
    expect(validateDebateSettings({ theme: 't', maxTurns: 5, participants: participants.slice(0, 2) })).toHaveLength(1);
  });
});
