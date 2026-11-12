// 画面の処理のうち、ブラウザや通信に触れない部分(発言のまとめ方、再接続の間隔、表示の言葉)。
// 仕様: docs/04-app/README.md「画面(SPA)」「WebSocket API」
import type { Debate, DebaterRole, Message, Positions } from '@agorawl/contract';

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

/** 議論の作成で選べるターン数(4〜50の偶数) */
export const TURN_OPTIONS = Array.from({ length: 24 }, (_, i) => 4 + i * 2);
export const DEFAULT_TURNS = 10;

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
