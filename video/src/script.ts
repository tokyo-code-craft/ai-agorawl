// 台本データ(工程間の共通の取り決め)。docs/06-explainer-video/README.md「台本データ」
import { readFileSync } from 'node:fs';
import { CHARACTERS, type SpeakerId } from './characters.ts';

export interface ScriptLine {
  speaker: SpeakerId;
  /** 字幕に出す文 */
  text: string;
  /** 読み上げる文。字幕と読み方を変えたいときだけ書く(例: 「Bedrock」を「ベッドロック」と読ませる) */
  reading?: string;
  /** 表情。省くと normal */
  expression?: string;
}

export interface Bgm {
  /** 曲のファイル(video/ からの道のり。素材なので assets/bgm/ に置き、コミットしない) */
  file: string;
  /** 音量(0〜1)。省くと BGM_VOLUME */
  volume?: number;
}

export interface Script {
  title: string;
  /** 背景の画像(video/ からの道のり。素材なので assets/backgrounds/ に置き、コミットしない)。省くと既定の色 */
  background?: string;
  /** BGM。省くと流さない */
  bgm?: Bgm;
  lines: ScriptLine[];
}

/** BGM の既定の音量。声の邪魔にならないよう小さめにする */
export const BGM_VOLUME = 0.04;

/** 台本を読み、話し手と表情が設定にあるかを確かめる */
export function parseScript(json: string): Script {
  const s = JSON.parse(json) as Script;
  if (typeof s.title !== 'string' || !Array.isArray(s.lines) || s.lines.length === 0) {
    throw new Error('台本には title と、1行以上の lines が要る');
  }
  if (s.background !== undefined && (typeof s.background !== 'string' || !s.background)) {
    throw new Error('background は画像のファイルの道のり');
  }
  if (s.bgm !== undefined) {
    if (typeof s.bgm.file !== 'string' || !s.bgm.file) throw new Error('bgm には file が要る');
    const v = s.bgm.volume;
    if (v !== undefined && !(typeof v === 'number' && v >= 0 && v <= 1)) throw new Error('bgm の volume は 0〜1');
  }
  s.lines.forEach((l, i) => {
    const c = CHARACTERS[l.speaker];
    if (!c) throw new Error(`${i + 1}行目: 話し手 ${l.speaker} がいない`);
    if (!l.text) throw new Error(`${i + 1}行目: text が空`);
    if (l.expression && !c.expressions[l.expression]) {
      throw new Error(`${i + 1}行目: ${c.name}に表情 ${l.expression} がない(${Object.keys(c.expressions).join('、')})`);
    }
  });
  return s;
}

export const readScript = (file: string): Script => parseScript(readFileSync(file, 'utf-8'));
