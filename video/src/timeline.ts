// セリフを時間の上に並べる(Remotion と CLI の両方で使う。Node の機能を使わない)
// docs/06-explainer-video/README.md「映像」
import type { ScriptLine } from './script.ts';
import type { VoiceLine } from './voice/build.ts';

export const FPS = 30;
/** 動画の始まりと終わりの間(秒) */
export const EDGE_SEC = 0.5;
/** セリフとセリフの間(秒) */
export const GAP_SEC = 0.3;

export interface TimedLine extends ScriptLine {
  voice: VoiceLine;
  /** 始まりのフレーム */
  from: number;
  /** 長さのフレーム */
  frames: number;
}

export function layout(lines: ScriptLine[], voices: VoiceLine[]): { lines: TimedLine[]; totalFrames: number } {
  let t = EDGE_SEC;
  const timed = lines.map((line, i) => {
    const voice = voices[i];
    const from = Math.round(t * FPS);
    const frames = Math.max(1, Math.ceil(voice.duration * FPS));
    t += frames / FPS + GAP_SEC;
    return { ...line, voice, from, frames };
  });
  const last = timed[timed.length - 1];
  return { lines: timed, totalFrames: last.from + last.frames + Math.round(EDGE_SEC * FPS) };
}

/** その時点で口を開けているか(秒は、セリフの始まりからの時間) */
export const isMouthOpen = (voice: VoiceLine, sec: number) => voice.mouth.some(([s, e]) => s <= sec && sec < e);
