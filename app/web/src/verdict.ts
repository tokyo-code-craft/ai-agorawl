// 判定の節の組み立て(多数決の内訳、審判の名前、項目ごとの点数)。画面に触れない部分。
// 仕様: docs/04-app/README.md「判定の節」
import type { DebaterNotes, DebaterRole, Judgment, Message, Positions, Verdict } from '@agorawl/contract';

/** 表示用のモデル名。知らないモデルIDは、そのまま出す */
const MODEL_NAMES: Record<string, string> = {
  'openai.gpt-oss-120b-1:0': 'OpenAI gpt-oss-120b',
  'qwen.qwen3-235b-a22b-2507-v1:0': 'Qwen3 235B',
  'deepseek.v3.2': 'DeepSeek V3.2',
};

export function judgeName(index: number, modelId: string): string {
  return `審判${index + 1}(${MODEL_NAMES[modelId] ?? modelId})`;
}

/** 勝者の名前(引き分けは「引き分け」) */
export function sideWinner(winner: Judgment['winner'], positions: Positions): string {
  return winner === 'draw' ? '引き分け' : `${positions[winner]}の勝ち`;
}

/**
 * 多数決の結果。何人の審判がその勝者を選んだかも示す。
 * 多数決の勝者がない(項目を加える前の)判定は、1人目の審判の勝者を出す
 */
export function majorityText(verdict: Verdict, positions: Positions): string {
  const n = verdict.judgments.length;
  const winner = verdict.winner ?? verdict.judgments[0]?.winner;
  if (!winner) return '';
  const votes = verdict.judgments.filter((j) => j.winner === winner).length;
  if (n <= 1) return sideWinner(winner, positions);
  // 過半数の審判が同じ勝者を選ばなかった引き分け
  if (winner === 'draw' && votes * 2 <= n) return `引き分け(審判${n}人の判定が分かれた)`;
  return `${sideWinner(winner, positions)}(審判${n}人のうち${votes}人)`;
}

/** IDの説明(docs/04-app/README.md「判定の節」) */
export const ID_LEGEND = 'C1、C2…は主張(自分の立場が良い理由)、R1、R2…は反論(相手の主張の弱さを突く指摘)。番号は先攻と後攻で別々に振る。';

export const CRITERION_LABELS = { logic: '論理', evidence: '根拠', rebuttal: '反論', response: '応答' } as const;

const CLAIM_STATUS = { defending: '守る', abandoned: '捨てる' } as const;
const REBUTTAL_STATUS = { won: '獲得', pursuing: '追及中', dropped: '断念' } as const;

export interface ItemRow {
  id: string;
  kind: 'claim' | 'rebuttal';
  text: string;
  /** 反論の対象 */
  target?: string;
  /** 討論者の状態(守る・捨てる、獲得・追及中・断念) */
  status: string;
  /** 討論者の点数 */
  score: number;
  /** 審判ごとの点数(judgments の順)。審判に渡していない項目は '-' */
  judgeScores: (number | '-')[];
}

/** その側の最後の作戦メモ */
export function lastNotes(messages: Message[], role: DebaterRole): DebaterNotes | undefined {
  return [...messages].sort((a, b) => b.turn - a.turn).find((m) => m.role === role && m.notes)?.notes;
}

/**
 * 項目ごとの点数の表の行。項目は、その側の最後の作戦メモにあるもの。
 * 審判が項目ごとの点数を付けていない(古い)判定なら、空
 */
export function itemRows(messages: Message[], role: DebaterRole, judgments: Judgment[]): ItemRow[] {
  const scored = judgments.some((j) => j[role].claims || j[role].rebuttals);
  const notes = lastNotes(messages, role);
  if (!scored || !notes) return [];
  const judged = (kind: 'claims' | 'rebuttals', id: string) =>
    judgments.map((j) => j[role][kind]?.find((x) => x.id === id)?.score ?? ('-' as const));
  return [
    ...notes.claims.map((c) => ({
      id: c.id,
      kind: 'claim' as const,
      text: c.text,
      status: CLAIM_STATUS[c.status],
      score: c.score,
      judgeScores: judged('claims', c.id),
    })),
    ...notes.rebuttals.map((r) => ({
      id: r.id,
      kind: 'rebuttal' as const,
      text: r.text,
      target: r.target,
      status: REBUTTAL_STATUS[r.status],
      score: r.score,
      judgeScores: judged('rebuttals', r.id),
    })),
  ];
}

/** 作戦メモの状態の表示(発言ごとの作戦メモで使う) */
export const claimStatusLabel = (s: keyof typeof CLAIM_STATUS) => CLAIM_STATUS[s];
export const rebuttalStatusLabel = (s: keyof typeof REBUTTAL_STATUS) => REBUTTAL_STATUS[s];
