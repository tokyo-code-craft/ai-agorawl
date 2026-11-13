// 画面の処理のうち、ブラウザや通信に触れない部分(発言のまとめ方、再接続の間隔、表示の言葉)。
// 仕様: docs/04-app/README.md「画面(SPA)」「WebSocket API」
import { API_MAX_TURNS } from '@agorawl/api/types';
import type { Debate, DebaterRole, Message, Positions, Source } from '@agorawl/contract';

/** 発言を turn で重複を除き、turn の順に並べる。同じ turn は後から来たほうで置き換える */
export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byTurn = new Map<number, Message>();
  for (const m of [...current, ...incoming]) byTurn.set(m.turn, m);
  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}

/** 再接続までの待ち時間。1秒から倍に延ばし、最大30秒(attempt は0始まり) */
export function reconnectDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30_000);
}

/** 議論の作成で選べるターン数(4〜10の偶数。HTTP APIで作れるのは10ターンまで) */
export const TURN_OPTIONS = Array.from({ length: (API_MAX_TURNS - 4) / 2 + 1 }, (_, i) => 4 + i * 2);
export const DEFAULT_TURNS = 10;

/** 立ち絵のあるキャラクターと、モデルIDの見分け方(docs/04-app/README.md「議論の画面」の「発言のアイコン」) */
const CHARACTERS: { id: string; name: string; match: (modelId: string) => boolean }[] = [
  { id: 'claude', name: 'Claude', match: (m) => m.includes('anthropic.') },
];

/** 発言のアイコンの画像。立ち絵のないモデルは null */
export function characterIcon(modelId: string): { src: string; name: string } | null {
  const c = CHARACTERS.find((x) => x.match(modelId));
  return c ? { src: `/characters/${c.id}-icon.png`, name: c.name } : null;
}

/** ポーズの絵(画面用に縮めた版)。立ち絵のないモデルは null(docs/05-persona-illustration/README.md「ポーズ」) */
export function characterPose(modelId: string, pose: 'debate' | 'win' | 'lose' | 'think'): { src: string; name: string } | null {
  const c = CHARACTERS.find((x) => x.match(modelId));
  return c ? { src: `/characters/${c.id}-${pose}-sm.png`, name: c.name } : null;
}

/** 議論の先攻または後攻のモデルID。古い議論などで分からなければ空文字 */
export function participantModel(debate: Pick<Debate, 'participants'>, role: DebaterRole): string {
  return debate.participants?.find((p) => p.role === role)?.modelId ?? '';
}

/** 端末の設定で動きを減らしているか */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const STATUS_LABELS: Record<Debate['status'], string> = { running: '議論中', done: '終了', failed: '失敗' };
export const statusLabel = (s: Debate['status']) => STATUS_LABELS[s];

const END_REASON_LABELS: Record<NonNullable<Debate['endReason']>, string> = {
  maxTurns: '最大ターン数に到達',
  conceded: '投了',
  exhausted: '両者の攻め手が尽きて引き分け',
};
export const endReasonLabel = (r: Debate['endReason']) => (r ? END_REASON_LABELS[r] : '');

/** 勝者の表示。判定がなければ空(投了は投了した側の負け) */
export function winnerLabel(d: Pick<Debate, 'positions' | 'endReason' | 'concededBy'> & { winner?: DebaterRole | 'draw' }): string {
  if (d.endReason === 'conceded' && d.concededBy) return `${d.positions[d.concededBy === 'pro' ? 'con' : 'pro']}の勝ち(投了)`;
  if (d.endReason === 'exhausted') return '引き分け';
  if (!d.winner) return '';
  return d.winner === 'draw' ? '引き分け' : `${d.positions[d.winner]}の勝ち`;
}

/** 発言者の立場の名前(司会を廃止する前の議論の司会の発言は「司会」) */
export function speakerLabel(role: string, positions: Positions): string {
  return role === 'pro' || role === 'con' ? positions[role] : '司会';
}

/** 日時の表示(日本時間) */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });
}

/** 資料一覧: 各発言の sources を、資料の番号の順に並べたもの(docs/04-app/README.md「資料一覧の節」) */
export function collectSources(messages: Message[]): Source[] {
  const byId = new Map<number, Source>();
  for (const m of messages) for (const s of m.sources ?? []) byId.set(s.id, s);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** 文を、資料の番号([3] など)とそれ以外の文字に分ける。番号は数で、ほかは文字のまま返す */
export function splitCitations(text: string): (string | number)[] {
  const parts: (string | number)[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(Number(m[1]));
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** 発言の段階(立論はターン1・2。投了の発言は「投了」)。司会を廃止する前の議論の司会の発言は「総括」 */
export function stageLabel(m: Pick<Message, 'turn' | 'role' | 'conceded'>): string {
  if (m.role !== 'pro' && m.role !== 'con') return '総括';
  if (m.conceded) return '投了';
  return m.turn <= 2 ? '立論' : '攻防';
}

/** 立場の名前。持たない古い議論(賛成・反対の形だったころのもの)は「賛成」「反対」とする */
export function positionsOf(d: { positions?: Positions }): Positions {
  return d.positions ?? { pro: '賛成', con: '反対' };
}

/** スクロールの動き。端末の設定で動きを減らしている人には動かさない */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
