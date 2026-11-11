// 審判の出力の読み取りと、合計・勝者の計算。
// 仕様: docs/03-engine/README.md「優劣判定」、docs/03-engine/prompts.md「審判」
import {
  CRITERIA,
  type ClaimJudgment,
  type Criterion,
  type DebaterRole,
  type Judgment,
  type Message,
  type SideJudgment,
} from '@agorawl/contract';
import type { JudgeClaim } from './prompts';
import { OutputFormatError } from './errors';

/**
 * 審判の出力(JSON)から採点を取り出し、合計と勝者を付ける。形式が誤っていれば OutputFormatError。
 * claimIds は審判に渡した主張のID。そのすべてに点数があることを確かめる
 */
export function parseJudgeOutput(
  text: string,
  modelId: string,
  createdAt: string,
  claimIds: Record<DebaterRole, string[]>,
): Judgment {
  const body = text.replace(/```(?:json)?/gi, '');
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new OutputFormatError('審判の出力にJSONがありません');
  let raw: unknown;
  try {
    raw = JSON.parse(body.slice(start, end + 1));
  } catch (err) {
    throw new OutputFormatError(`審判の出力がJSONとして読めません: ${(err as Error).message}`);
  }
  if (!isObject(raw)) throw new OutputFormatError('審判の出力がオブジェクトではありません');

  const claims = isObject(raw.claims) ? raw.claims : {};
  const pro = { ...side(raw.pro, 'pro'), claims: claimScores(claims.pro, claimIds.pro, 'pro') };
  const con = { ...side(raw.con, 'con'), claims: claimScores(claims.con, claimIds.con, 'con') };
  const winner = pro.total > con.total ? 'pro' : con.total > pro.total ? 'con' : 'draw';
  return { modelId, pro, con, winner, createdAt };
}

function side(v: unknown, name: string): SideJudgment {
  if (!isObject(v) || !isObject(v.scores)) throw new OutputFormatError(`${name}.scores がありません`);
  const rawScores = v.scores;
  const scores = Object.fromEntries(
    CRITERIA.map((c) => {
      const s = rawScores[c];
      if (typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 10) {
        throw new OutputFormatError(`${name}.scores.${c} は0〜10の数値にしてください`);
      }
      return [c, Math.round(s)];
    }),
  ) as Record<Criterion, number>;
  if (typeof v.reason !== 'string' || v.reason.trim() === '') {
    throw new OutputFormatError(`${name}.reason が空です`);
  }
  const total = CRITERIA.reduce((sum, c) => sum + scores[c], 0);
  return { scores, total, reason: v.reason.trim() };
}

/** 渡した主張のすべてに0〜10の点数があること。渡していないIDは無視し、同じIDは最初のものを使う */
function claimScores(v: unknown, ids: string[], name: string): ClaimJudgment[] {
  if (ids.length === 0) return [];
  if (!Array.isArray(v)) throw new OutputFormatError(`claims.${name} は配列にしてください`);
  const found = new Map<string, number>();
  for (const item of v) {
    if (!isObject(item) || typeof item.id !== 'string') continue;
    const id = item.id.trim();
    if (found.has(id)) continue;
    const s = item.score;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 10) {
      throw new OutputFormatError(`claims.${name} の ${id} の score は0〜10の数値にしてください`);
    }
    found.set(id, Math.round(s));
  }
  return ids.map((id) => {
    const score = found.get(id);
    if (score === undefined) throw new OutputFormatError(`claims.${name} に ${id} の点数がありません`);
    return { id, score };
  });
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * その側の最終の主張一覧(最後の発言の作戦メモにある主張)を、IDと内容だけにして返す。
 * 討論者が付けた点数と状態は審判に渡さない(仕様: docs/03-engine/README.md「主張ごとの採点」)
 */
export function finalClaims(messages: Message[], role: DebaterRole): JudgeClaim[] {
  const last = [...messages].sort((a, b) => b.turn - a.turn).find((m) => m.role === role && m.notes);
  return (last?.notes?.claims ?? []).map(({ id, text }) => ({ id, text }));
}
