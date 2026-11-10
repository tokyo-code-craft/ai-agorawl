import { describe, expect, it } from 'vitest';
import { validateDebateSettings, type Participant, type Positions } from '@agorawl/contract';

const participants: Participant[] = [
  { role: 'pro', modelId: 'jp.anthropic.claude-haiku-4-5-20251001-v1:0' },
  { role: 'con', modelId: 'jp.amazon.nova-2-lite-v1:0' },
  { role: 'moderator', modelId: 'openai.gpt-oss-120b-1:0' },
];
const positions: Positions = { pro: '週休3日制', con: '週休2日制' };
const base = { theme: 't', positions, maxTurns: 5, participants };

describe('validateDebateSettings', () => {
  it('妥当な設定はエラーなし', () => {
    expect(validateDebateSettings({ ...base, theme: 'テーマ', maxTurns: 7 })).toEqual([]);
  });

  it('maxTurns は5〜51の奇数のみ', () => {
    for (const ok of [5, 7, 19, 31, 51]) {
      expect(validateDebateSettings({ ...base, maxTurns: ok })).toEqual([]);
    }
    for (const ng of [3, 4, 6, 30, 52, 53, 7.5]) {
      expect(validateDebateSettings({ ...base, maxTurns: ng })).toHaveLength(1);
    }
  });

  it('テーマは空白を除いて1〜200文字', () => {
    expect(validateDebateSettings({ ...base, theme: '   ' })).toHaveLength(1);
    expect(validateDebateSettings({ ...base, theme: 'あ'.repeat(201) })).toHaveLength(1);
  });

  it('立場の名前は先攻・後攻とも空白を除いて1〜50文字', () => {
    expect(validateDebateSettings({ ...base, positions: { pro: 'あ'.repeat(50), con: 'い' } })).toEqual([]);
    expect(validateDebateSettings({ ...base, positions: { pro: '  ', con: '週休2日制' } })).toHaveLength(1);
    expect(validateDebateSettings({ ...base, positions: { pro: '週休3日制', con: 'あ'.repeat(51) } })).toHaveLength(1);
  });

  it('立場の名前がないとエラー', () => {
    const missing = { ...base, positions: undefined as unknown as Positions };
    expect(validateDebateSettings(missing)).toHaveLength(2);
  });

  it('先攻と後攻の立場は異なる文にする(前後の空白は無視する)', () => {
    expect(validateDebateSettings({ ...base, positions: { pro: '週休3日制', con: ' 週休3日制 ' } })).toHaveLength(1);
  });

  it('先攻と後攻が同じモデルでもよい', () => {
    const same = participants.map((p) => (p.role === 'con' ? { ...p, modelId: participants[0]!.modelId } : p));
    expect(validateDebateSettings({ ...base, participants: same })).toEqual([]);
  });

  it('審判は先攻・後攻と異なるモデル', () => {
    const judges = [{ modelId: participants[2]!.modelId }];
    expect(validateDebateSettings({ ...base, judges })).toEqual([]);
    const same = [{ modelId: participants[0]!.modelId }];
    expect(validateDebateSettings({ ...base, judges: same })).toHaveLength(1);
  });

  it('役割が欠けているとエラー', () => {
    expect(validateDebateSettings({ ...base, participants: participants.slice(0, 2) })).toHaveLength(1);
  });
});
