import { describe, expect, it } from 'vitest';
import type { DebaterNotes, Positions } from '@agorawl/contract';
import {
  buildConcessionSystemPrompt,
  buildConcessionUserMessage,
  buildDebaterSystemPrompt,
  buildDebaterUserMessage,
  buildJudgeSystemPrompt,
  buildJudgeUserMessage,
  buildModeratorSystemPrompt,
  buildModeratorUserMessage,
  EVALUATION_CRITERIA,
  visibleToDebater,
} from '../src/prompts';

const NOTES: DebaterNotes = {
  claims: [{ id: 'C1', text: '通勤がない', score: 7, status: 'defending' }],
  rebuttals: [{ id: 'R1', target: '対面の価値', text: '代替できる', score: 5, status: 'pursuing' }],
};

const POSITIONS: Positions = { pro: '週休3日制', con: '週休2日制' };
const SETTING = { theme: '週休は何日がよいか', positions: POSITIONS };

describe('buildDebaterSystemPrompt', () => {
  it('テーマ、自分と相手の立場、根拠のルール、出力の形式を含む', () => {
    const p = buildDebaterSystemPrompt('con', SETTING);
    expect(p).toContain('テーマ:「週休は何日がよいか」');
    expect(p).toContain('あなたの立場:「週休2日制」');
    expect(p).toContain('相手の立場:「週休3日制」');
    expect(p).toContain('立場(「週休2日制」)は最後まで変えない');
    expect(p).toContain('主張は、自分の立場(「週休2日制」)が良い理由で、相手の主張がなくても成り立つもの');
    expect(p).toContain('相手の主張の弱さを突く論点は、主張ではなく反論一覧に書く');
    expect(p).toContain('自分の立場に反する内容は書かない');
    expect(p).not.toMatch(/賛成|反対/);
    expect(p).toContain('統計の数字');
    expect(p).toContain('<notes>');
    expect(p).toContain('<speech>');
    expect(p).toContain('作戦については、発言で触れない。ただし、主張の撤回は発言で述べてよい');
    // 撤回するかは評価の基準(logic)で促し、発言のルールでは指示しない
    expect(p).not.toContain('撤回すると発言で述べる');
    expect(p).toContain('撤回を発言で明言し、残る主張で論じる');
    expect(p).toContain('資料一覧の番号を付けて引用するときだけ');
    expect(p).toContain('search ツール');
  });
});

describe('buildDebaterUserMessage', () => {
  it('ターン1: 履歴と作戦メモは「まだありません」、立論の指示', () => {
    const m = buildDebaterUserMessage({
      role: 'pro',
      positions: POSITIONS,
      history: [],
      sources: [],
      previousNotes: undefined,
      turn: 1,
      stage: 'opening',
      remaining: 7,
    });
    expect(m).toBe(
      [
        'これまでの発言:',
        '(まだありません)',
        '',
        '資料一覧:',
        '(まだありません)',
        '',
        'あなたの前回の作戦メモ:',
        '(まだありません)',
        '',
        'あなたの番です(ターン1、立論)。このターンを含めて、あなたの発言は残り7回です。',
        '自分の立場の主張を2〜3点立てて主張一覧を作り、述べてください。立論では相手の発言を見ずに述べるので、反論一覧は空にしてください。',
      ].join('\n'),
    );
  });

  it('自分の最初の攻防(ターン3・4)では、相手の立論への反論一覧を作らせ、反論を受けていなければ守りは不要と伝える', () => {
    for (const [role, turn] of [['pro', 3], ['con', 4]] as const) {
      const m = buildDebaterUserMessage({
        role,
        positions: POSITIONS,
        history: [
          { turn: 1, role: 'pro', content: '先攻の立論' },
          { turn: 2, role: 'con', content: '後攻の立論' },
        ],
        sources: [],
        previousNotes: NOTES,
        turn,
        stage: 'exchange',
        remaining: 6,
      });
      expect(m).toContain('[ターン2 ' + (role === 'pro' ? '相手(週休2日制)' : 'あなた(週休2日制)') + '・立論] 後攻の立論');
      expect(m).toContain(`あなたの番です(ターン${turn}、攻防)`);
      expect(m).toContain('相手の立論を読み、相手の主張への反論を反論一覧に加えて追及してください');
      expect(m).toContain('まだ反論を受けていなければ、守りは要りません');
    }
  });

  it('2回目以降は前回の作戦メモを渡し、守りと攻めを指示する。話者と検索した側は立場の名前で書き、モデル名は含めない', () => {
    const m = buildDebaterUserMessage({
      role: 'pro',
      positions: POSITIONS,
      history: [
        { turn: 1, role: 'pro', content: '先攻の立論' },
        { turn: 2, role: 'con', content: '後攻の立論' },
        { turn: 3, role: 'pro', content: '先攻の攻め' },
        { turn: 4, role: 'con', content: '後攻の攻め' },
      ],
      sources: [{ id: 1, turn: 2, role: 'con', query: '週休3日 事例', text: '事例の要約', urls: ['https://example.com/a'] }],
      previousNotes: NOTES,
      turn: 5,
      stage: 'exchange',
      remaining: 5,
    });
    expect(m).toContain('[ターン1 あなた(週休3日制)・立論] 先攻の立論');
    expect(m).toContain('[ターン2 相手(週休2日制)・立論] 後攻の立論');
    expect(m).toContain('[ターン4 相手(週休2日制)・攻防] 後攻の攻め');
    expect(m).toContain('[1] 検索語「週休3日 事例」(ターン2 相手(週休2日制)が検索): 事例の要約 出典: https://example.com/a');
    expect(m).toContain('"id": "R1"');
    expect(m).toContain('"status": "pursuing"');
    expect(m).toContain('残り5回');
    expect(m).not.toContain('守りは要りません');
    expect(m).toContain('守り:');
    // 主張を足すように促す指示はしない(足すこと自体は作戦メモの更新としてできる)
    expect(m).not.toContain('新しい主張として主張一覧に加えてください');
    expect(m).toContain('相手の主張の弱さを突く論点は、反論一覧に加えてください');
    expect(m).toContain('相手の主張の弱さを突く論点は、反論一覧に加えてください');
    expect(m).not.toMatch(/anthropic|amazon|openai/);
  });
});

describe('visibleToDebater', () => {
  const history = [{ turn: 1, role: 'pro' as const, content: '先攻の立論' }];

  it('立論のターン(1・2)では、相手の発言も資料も渡さない', () => {
    expect(visibleToDebater(history, 1)).toEqual([]);
    expect(visibleToDebater(history, 2)).toEqual([]);
  });

  it('攻防のターン(3〜)では、すべて渡す', () => {
    expect(visibleToDebater(history, 3)).toEqual(history);
  });
});

describe('投了', () => {
  it('あなたと相手の区別を立場の名前で明示し、履歴も本人の視点で書く', () => {
    const p = buildConcessionSystemPrompt('con', SETTING);
    expect(p).toContain('あなたの立場:「週休2日制」');
    expect(p).toContain('あなた(週休2日制)の主張は');
    expect(p).toContain('相手(週休3日制)の主張は');
    const m = buildConcessionUserMessage({
      role: 'con',
      positions: POSITIONS,
      history: [{ turn: 1, role: 'pro', content: '先攻の立論' }],
      notes: NOTES,
      turn: 2,
    });
    expect(m).toContain('[ターン1 相手(週休3日制)・立論] 先攻の立論');
    expect(m).toContain('あなたの番です(ターン2、投了)');
  });
});

describe('評価の基準', () => {
  it('先攻・後攻と審判のシステムプロンプトに同じ基準が入る', () => {
    const criteria = EVALUATION_CRITERIA.join('\n');
    expect(buildDebaterSystemPrompt('pro', SETTING)).toContain(criteria);
    expect(buildDebaterSystemPrompt('con', SETTING)).toContain(criteria);
    expect(buildJudgeSystemPrompt(SETTING)).toContain(criteria);
  });

  it('先頭に用語の意味を置き、基準の名前は用語で書く(審判は作戦メモの説明を受け取らないため)', () => {
    const criteria = EVALUATION_CRITERIA.join('\n');
    expect(criteria.startsWith('用語(評価の基準で使う言葉の意味):')).toBe(true);
    for (const term of ['主張', '反論', '追及', '受けた反論', '崩された主張', '持ちこたえた主張', '資料', '引用']) {
      expect(criteria).toContain(`- ${term}: `);
    }
    expect(criteria.indexOf('用語(')).toBeLessThan(criteria.indexOf('評価の基準('));
    expect(criteria).toContain('- response(受けた反論への応答)');
    expect(criteria).not.toContain('追及への応答');
  });

  it('言い直しの追及とブログを主軸にすることを低い評価として挙げる', () => {
    const criteria = EVALUATION_CRITERIA.join('\n');
    expect(criteria).toContain('既存の根拠で同じ反論を言い直す');
    // 論点を選んで深く論じることを促す(Issue #27)
    expect(criteria).toContain('相手の主張の中から、崩す効果が最も大きいものを選んで、反論を深く追及する');
    expect(criteria).toContain('相手の主張の多くに毎回少しずつ反論し、1つずつの掘り下げが浅い');
    expect(criteria).toContain('受けた反論のうち、自分の主張にとって影響の大きいものに正面から答える');
    expect(criteria).toContain('1回の発言で扱う主張や反論が少ないこと自体は、評価を下げない');
    // 意味のあいまいな「論点」で基準を書かない(用語の「主張」の定義の中だけで使う)
    expect(criteria.replace(/- 主張: [^\n]*/, '')).not.toContain('論点');
    // 並べる形の言葉は基準に入れない(「3点以下」は主張の点数の区切りなので対象外)
    expect(criteria).not.toMatch(/三つ|3つ|第一に/);
    expect(criteria).toContain('個人のブログ');
    expect(criteria).toContain('新しい根拠か新しい角度を加える');
  });

  it('自分の主張との対比で相手の弱さを示す反論を高い評価として挙げる', () => {
    const criteria = EVALUATION_CRITERIA.join('\n');
    expect(criteria).toContain('自分の主張の良さを示したうえで、その対比で相手の主張の弱さを示す');
  });
});

describe('審判', () => {
  it('4つの基準と、立場と出力のキーの対応を含む。履歴は立場の名前と司会のラベルで、作戦メモを含まない', () => {
    const p = buildJudgeSystemPrompt(SETTING);
    for (const k of ['logic', 'evidence', 'rebuttal', 'response']) expect(p).toContain(k);
    expect(p).toContain('立場: 先に話す側は「週休3日制」、後に話す側は「週休2日制」');
    expect(p).toContain('出力の形式(pro は「週休3日制」側、con は「週休2日制」側の採点。claims には主張一覧のすべての主張を書く)');
    expect(p).toContain('先に、下の「主張一覧」にある両者の主張を、1件ずつ0〜10の整数で採点する。');
    expect(p).toContain('logic と response は、主張ごとの点数も踏まえて採点する。');
    expect(p.indexOf('"claims"')).toBeLessThan(p.indexOf('"scores"'));
    expect(p).toContain('どちらか一方の立場だけに立証の責任を負わせない');
    expect(p).toContain('出力はJSONのみ');
    expect(p).toContain('示していないこと自体は、評価を下げない');
    expect(p).toContain('引用が資料の内容と合っている');
    expect(p).not.toMatch(/賛成|反対/);
    const m = buildJudgeUserMessage(
      [
        { turn: 1, role: 'pro', content: '先攻の立論' },
        { turn: 2, role: 'con', content: '後攻の立論' },
        { turn: 3, role: 'pro', content: '先攻の攻防' },
        { turn: 4, role: 'moderator', content: '総括' },
      ],
      [{ id: 1, turn: 1, role: 'pro', query: 'q', text: '要約', urls: [] }],
      POSITIONS,
      { pro: [{ id: 'C1', text: '先攻の主張' }], con: [] },
    );
    // 主張一覧はIDと内容だけ。主張がない側は「(なし)」
    expect(m).toContain(['主張一覧:', '週休3日制側:', 'C1: 先攻の主張', '週休2日制側:', '(なし)'].join('\n'));
    expect(m).toContain('[1] 検索語「q」(ターン1 週休3日制側が検索): 要約 出典: (なし)');
    expect(m).toContain('[ターン1 週休3日制側・立論] 先攻の立論');
    expect(m).toContain('[ターン2 週休2日制側・立論] 後攻の立論');
    expect(m).toContain('[ターン3 週休3日制側・攻防] 先攻の攻防');
    expect(m).toContain('[ターン4 司会・総括] 総括');
    expect(m).not.toContain('あなた');
  });
});

describe('司会', () => {
  it('勝敗は判定しない。テーマと2つの立場を伝える', () => {
    const p = buildModeratorSystemPrompt(SETTING);
    expect(p).toContain('中立な司会者');
    expect(p).toContain('立場:「週休3日制」と「週休2日制」');
    expect(p).toContain('勝敗は判定しない');
    expect(p).toContain('テーマの結論がどちらかを述べない');
    expect(p).toContain('600字程度');
  });

  it('投了で終わった場合は、投了した側を立場の名前で伝える。履歴に作戦メモは入れない', () => {
    const m = buildModeratorUserMessage({
      history: [
        { turn: 1, role: 'pro', content: '先攻の立論' },
        { turn: 2, role: 'con', content: '負けを認めます', conceded: true },
      ],
      positions: POSITIONS,
      turn: 3,
    });
    expect(m).toContain('[ターン2 週休2日制側・投了] 負けを認めます');
    expect(m).toContain('ターン2で週休2日制側が負けを認め、議論が終わりました。');
    expect(m).not.toContain('claims');
  });

  it('引き分けで終わった場合は、その旨を伝える', () => {
    const m = buildModeratorUserMessage({
      history: [
        { turn: 3, role: 'pro', content: '先攻の攻防' },
        { turn: 4, role: 'con', content: '後攻の攻防', exhausted: true },
      ],
      positions: POSITIONS,
      turn: 5,
    });
    expect(m).toContain('ターン4で両者とも追及中の反論がなくなり、引き分けで議論が終わりました。');
  });
});
