// AIに見た目を聞く質問と、答えの読み取り。仕様: docs/05-persona-illustration/README.md「見た目をAIに聞く」
import { STYLE } from './characters';

export const QUESTION = `あなたは、AI同士が議論する Web サービスで、討論者として登場します。あなた自身がキャラクターになるとしたら、どんな見た目ですか。コミカルでゆるキャラ風の2Dのイラストにします。会社のロゴや、既存のキャラクターには似せないでください。次の形の JSON だけで答えてください。

{
  "motif": "何の生き物・ものか",
  "reason": "なぜそれにしたか(日本語)",
  "colors": ["主な色を2〜3色"],
  "outfit": "服装",
  "prop": "持ち物(1つ)",
  "pose": "しぐさ",
  "expression": "表情",
  "personality": ["性格を3語"],
  "imagePrompt": "画像生成への外見の指示(英語、1〜2文。画風や背景は書かず、外見だけ)"
}`;

export interface Answer {
  motif: string;
  reason: string;
  colors: string[];
  outfit: string;
  prop: string;
  pose: string;
  expression: string;
  personality: string[];
  imagePrompt: string;
}

const STRING_KEYS = ['motif', 'reason', 'outfit', 'prop', 'pose', 'expression', 'imagePrompt'] as const;
const ARRAY_KEYS = ['colors', 'personality'] as const;

/** モデルの応答から JSON を取り出し、答えの形を確かめる。前後の文やコードブロックの囲みは無視する */
export function parseAnswer(text: string): Answer {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('答えに JSON がありません');
  const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  const errors: string[] = [];
  for (const k of STRING_KEYS) {
    if (typeof obj[k] !== 'string' || !(obj[k] as string).trim()) errors.push(`${k} が文字列ではありません`);
  }
  for (const k of ARRAY_KEYS) {
    const v = obj[k];
    if (!Array.isArray(v) || v.length === 0 || !v.every((x) => typeof x === 'string')) errors.push(`${k} が文字列の配列ではありません`);
  }
  if (errors.length) throw new Error(`答えの形が違います: ${errors.join('、')}`);
  return Object.fromEntries([...STRING_KEYS, ...ARRAY_KEYS].map((k) => [k, obj[k]])) as unknown as Answer;
}

/** 画像の指示。共通の画風の指示に、答えの外見の指示をつなぐ */
export function buildImagePrompt(answer: Answer): string {
  return `${STYLE}, ${answer.imagePrompt.trim().replace(/\.$/, '')}`;
}
