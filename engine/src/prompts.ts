// プロンプトの組み立て。仕様: docs/03-engine/prompts.md
import type { DebaterNotes, DebaterRole, Message, Role, Source } from '@agorawl/contract';
import { sourceLines } from './sources';
import { STAGE_LABELS, type Stage } from './turn-plan';

const ROLE_LABELS: Record<Role, string> = {
  pro: '賛成',
  con: '反対',
  moderator: '司会',
};

export type HistoryItem = Pick<Message, 'turn' | 'role' | 'content' | 'conceded' | 'exhausted'>;

export function buildDebaterSystemPrompt(role: DebaterRole, theme: string): string {
  const side = ROLE_LABELS[role];
  return [
    `あなたはディベートの${side}側の討論者です。`,
    `テーマ:「${theme}」`,
    '',
    '目的:',
    '- 自分の主張を守り、相手の主張を崩して、点数を稼ぐ。',
    `- 立場(${side})は最後まで変えない。ただし、守りきれない個々の主張は捨ててよい。`,
    '',
    '作戦メモ:',
    '- 主張一覧: 自分の主張ごとに、ID(C1、C2…)、内容、点数、状態を持つ。',
    '  - 点数(0〜10の整数): その主張が相手の反論を受けてもどれだけ持ちこたえているか。相手の反論に根拠付きで答えられていれば高く、答えられていない反論が残っていれば低くする。',
    '  - 状態: defending(守る)か abandoned(捨てる)。',
    '- 反論一覧: 相手の主張への反論ごとに、ID(R1、R2…)、対象(相手のどの主張への反論か)、内容、点数を持つ。',
    '  - 点数(0〜10の整数): その反論で相手をどれだけ崩せているか。相手がはぐらかした、または根拠を示せなかったら高く、相手が根拠付きで直接答えたら低くする。相手がまだ答えていない反論は見込みで付ける。',
    '  - 8点以上は獲得(追及を終えて次の反論を探す)、4〜7点は追及中(追及を続ける)、3点以下は断念(次の反論を探す)として扱われる。',
    '- 点数は甘くせず、相手の発言を踏まえて正直に付ける。',
    '- 守っている主張(defending)が1件もなくなると、あなたの負け(投了)になる。',
    '- 両者とも追及中の反論がなくなると、引き分けで議論が終わる。',
    '- 毎ターン、相手の最新の発言を読んで一覧を更新する(主張・反論の追加、点数の更新、主張を捨てる)。同じ項目には同じIDを使い続ける。',
    '- 一度作った項目は一覧から消さない。主張は捨てる(abandoned)、反論は点数を下げて断念にする。',
    '',
    '根拠のルール:',
    '- 固有の事実(調査名、統計の数字、人名、企業名など)は、資料一覧の番号を付けて引用するときだけ使ってよい(例:「[3]によれば…」)。資料にない固有の事実は出さない。',
    '- 資料のない根拠は、論理、一般的な知識、仮の例(仮の例であると明示する)で示す。',
    '- 根拠が必要なら search ツールでWebを検索できる(1ターン3回まで)。結果は資料一覧に番号付きで追加され、相手と審判も読む。',
    '- 相手の根拠が示されていない、不確かである、または引用が資料の内容と合っていなければ、それを指摘してよい。',
    '',
    '発言のルール:',
    '- 日本語で、400字程度で述べる。',
    '- 相手の発言があるときは、守り(相手の反論に答える)と攻め(相手の主張を追及する)の両方を行う。',
    '- 相手の主張に反論するときは、相手の発言を短く引用してから反論する(例:「相手は『…』と言うが、…」)。',
    '- 発言には、見出し、話者名、前置き、点数、主張・反論のID(C1、R1など)を書かない。資料の番号([3]など)は書いてよい。',
    '- 残りの発言回数、点数、作戦メモ、自分の作戦については、発言で触れない。',
    '',
    '出力の形式(これ以外は書かない):',
    '<notes>',
    '{"claims":[{"id":"C1","text":"…","score":7,"status":"defending"}],"rebuttals":[{"id":"R1","target":"…","text":"…","score":6}]}',
    '</notes>',
    '<speech>',
    '発言の本文',
    '</speech>',
  ].join('\n');
}

const INSTRUCTIONS = {
  opening:
    '自分の立場の主張を2〜3点立てて主張一覧を作り、述べてください。相手の発言はまだないので、反論一覧は空にしてください。',
  firstExchange:
    '自分の立場の主張を2〜3点立てて主張一覧を作り、述べてください。あわせて、相手の主張への反論を反論一覧に加え、追及してください。',
  exchange:
    '守り: 相手の最新の発言で受けた反論に答えてください。攻め: 反論一覧から点数を稼げそうな反論を選んで追及し、必要なら新しい反論を加えてください。残りの発言回数を考えて、力を入れる反論を選んでください。',
};

export function buildDebaterUserMessage(params: {
  role: DebaterRole;
  history: HistoryItem[];
  sources: Source[];
  previousNotes: DebaterNotes | undefined;
  turn: number;
  stage: Exclude<Stage, 'summary'>;
  remaining: number;
}): string {
  const { role, history, sources, previousNotes, turn, stage, remaining } = params;
  const instruction =
    stage === 'opening'
      ? INSTRUCTIONS.opening
      : previousNotes
        ? INSTRUCTIONS.exchange
        : INSTRUCTIONS.firstExchange;

  return [
    ...historyLines(history, role),
    '',
    '資料一覧:',
    ...sourceLines(sources, role),
    '',
    'あなたの前回の作戦メモ:',
    previousNotes ? JSON.stringify(previousNotes, null, 2) : '(まだありません)',
    '',
    `あなたの番です(ターン${turn}、${STAGE_LABELS[stage]})。このターンを含めて、あなたの発言は残り${remaining}回です。`,
    instruction,
  ].join('\n');
}

export function buildConcessionSystemPrompt(role: DebaterRole, theme: string): string {
  const side = ROLE_LABELS[role];
  const opponent = ROLE_LABELS[opponentOf(role)];
  return [
    `あなたはディベートの${side}側の討論者です。`,
    `テーマ:「${theme}」`,
    'あなたは、この議論で負けを認めることになりました(守っている主張がなくなったため)。',
    '',
    'あなたと相手の区別:',
    `- あなた(${side})の主張は、作戦メモの主張一覧と、履歴で「あなた(${side})」と書かれた発言にあるもの。`,
    `- 相手(${opponent})の主張は、履歴で「相手(${opponent})」と書かれた発言にあるもの。`,
    '- 両者を取り違えない。',
    '',
    '守ること:',
    '- 負けを認める発言をする。相手の主張のうち、崩せなかった点や優れていた点を具体的に挙げる。',
    '- 日本語で、300字程度で述べる。',
    '- 発言の本文だけを出力する(見出し、話者名、前置き、点数、IDは書かない)。',
  ].join('\n');
}

export function buildConcessionUserMessage(params: {
  role: DebaterRole;
  history: HistoryItem[];
  notes: DebaterNotes;
  turn: number;
}): string {
  return [
    ...historyLines(params.history, params.role),
    '',
    'あなたの作戦メモ:',
    JSON.stringify(params.notes, null, 2),
    '',
    `あなたの番です(ターン${params.turn}、${STAGE_LABELS.concession})。`,
    '負けを認める発言をしてください。',
  ].join('\n');
}

export function buildModeratorSystemPrompt(theme: string): string {
  return [
    'あなたはディベートの中立な司会者です。',
    `テーマ:「${theme}」`,
    '',
    '守ること:',
    '- どちらの側にも肩入れしない。勝敗は判定しない。',
    '- どちらの主張が優勢か、テーマの結論がどちらかを述べない。投了・引き分けは事実として述べるにとどめる。',
    '- 両者の主な主張、対立した論点、議論で明らかになった点を整理して総括する。',
    '- 一方が負けを認めて終わった場合や、引き分けで終わった場合は、その経緯にも触れる。',
    '- 日本語で、600字程度で述べる。',
    '- 発言の本文だけを出力する。',
  ].join('\n');
}

export function buildModeratorUserMessage(params: { history: HistoryItem[]; turn: number }): string {
  const conceded = params.history.find((m) => m.conceded);
  const exhausted = params.history.find((m) => m.exhausted);
  return [
    ...historyLines(params.history),
    '',
    `あなたの番です(ターン${params.turn}、${STAGE_LABELS.summary})。`,
    '議論全体を総括してください。',
    ...(conceded
      ? [`ターン${conceded.turn}で${ROLE_LABELS[conceded.role]}側が負けを認め、議論が終わりました。`]
      : []),
    ...(exhausted
      ? [`ターン${exhausted.turn}で両者とも追及中の反論がなくなり、引き分けで議論が終わりました。`]
      : []),
  ].join('\n');
}

/**
 * 履歴は話者と段階のラベル付き。モデル名と作戦メモは入れない。
 * viewer(賛成・反対)を渡すと、話者を本人の視点で「あなた(反対)」「相手(賛成)」と書く。
 */
function historyLines(history: HistoryItem[], viewer?: DebaterRole): string[] {
  const speaker = (role: Role) => {
    if (!viewer || role === 'moderator') return ROLE_LABELS[role];
    return `${role === viewer ? 'あなた' : '相手'}(${ROLE_LABELS[role]})`;
  };
  const lines =
    history.length === 0
      ? ['(まだありません)']
      : history.map((m) => `[ターン${m.turn} ${speaker(m.role)}・${STAGE_LABELS[stageOfMessage(m)]}] ${m.content}`);
  return ['これまでの発言:', ...lines];
}

function opponentOf(role: DebaterRole): DebaterRole {
  return role === 'pro' ? 'con' : 'pro';
}

function stageOfMessage(m: HistoryItem): Stage | 'concession' {
  if (m.role === 'moderator') return 'summary';
  if (m.conceded) return 'concession';
  return m.turn === 1 ? 'opening' : 'exchange';
}

export function buildJudgeSystemPrompt(theme: string): string {
  return [
    'あなたはディベートの中立な審判です。',
    `テーマ:「${theme}」`,
    '',
    '守ること:',
    '- 賛成側と反対側の発言を、次の4つの基準で、それぞれ0〜10の整数で採点する。',
    '  - logic(論理の一貫性): 主張と推論に矛盾や飛躍がないか。',
    '  - evidence(根拠の確かさ): 固有の事実に資料の番号を付けて引用しているか、引用が資料の内容と合っているか。資料のない固有の事実を断定していないか。資料のない根拠は論理・一般的な知識・仮の例で示しているか。統計やデータを示していないこと自体は減点しない。',
    '  - rebuttal(反論の的確さ): 相手の発言を踏まえ、かみ合った反論をしているか。',
    '  - response(追及への応答): 相手の追及に正面から答えたか。はぐらかしていないか。',
    '- 発言の内容だけで採点する。テーマについてどちらの立場が正しいかでは採点しない。',
    '- 発言の順番(賛成が先に話す)や発言の長さで、有利・不利をつけない。',
    '- 司会の総括は議論の整理として参考にするだけで、採点の対象にしない。',
    '- 理由は、側ごとに日本語で200字程度で書く。',
    '- 出力はJSONのみとする(前置き、説明、コードブロックの記号は書かない)。',
    '',
    '出力の形式:',
    '{"pro":{"scores":{"logic":0,"evidence":0,"rebuttal":0,"response":0},"reason":"…"},"con":{"scores":{"logic":0,"evidence":0,"rebuttal":0,"response":0},"reason":"…"}}',
  ].join('\n');
}

/** 審判は第三者のため、話者は「賛成」「反対」「司会」と書く */
export function buildJudgeUserMessage(history: HistoryItem[], sources: Source[]): string {
  return [
    ...historyLines(history),
    '',
    '資料一覧:',
    ...sourceLines(sources),
    '',
    '議論は最大ターン数で終わりました。採点してください。',
  ].join('\n');
}
