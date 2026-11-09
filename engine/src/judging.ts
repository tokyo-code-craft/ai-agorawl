// 審判の出力の読み取りと、合計・勝者の計算。
// 仕様: docs/03-engine/README.md「優劣判定」、docs/03-engine/prompts.md「審判」
import { CRITERIA, type Criterion, type Judgment, type SideJudgment } from '@agorawl/contract';
import { OutputFormatError } from './errors';

/** 審判の出力(JSON)から採点を取り出し、合計と勝者を付ける。形式が誤っていれば OutputFormatError */
export function parseJudgeOutput(text: string, modelId: string, createdAt: string): Judgment {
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

  const pro = side(raw.pro, 'pro');
  const con = side(raw.con, 'con');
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

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
