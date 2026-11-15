// 掛け合いの映像。docs/06-explainer-video/README.md「映像」
import { AbsoluteFill, Html5Audio, Img, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { CHARACTERS, tachiePath, type SpeakerId } from '../characters.ts';
import { FPS, GAP_SEC, isMouthOpen, type TimedLine } from '../timeline.ts';

export interface ExplainerProps extends Record<string, unknown> {
  title: string;
  lines: TimedLine[];
  totalFrames: number;
  /** 背景の画像(Remotion の public/ からの道のり)。ないときは既定の色 */
  background?: string;
  /** BGM(Remotion の public/ からの道のりと音量)。ないときは流さない */
  bgm?: { file: string; volume: number };
  /** 立ち絵の PNG がある話し手と、その絵の大きさと、頭のてっぺんの位置(画素)。ない話し手は仮の絵 */
  tachie: Partial<Record<SpeakerId, TachieSize>>;
}

export interface TachieSize {
  width: number;
  height: number;
  /** 絵の上の端から、頭のてっぺん(透けていない画素のいちばん上)まで */
  headTop: number;
}

/** BGM を大きくしていく時間と、小さくしていく時間(秒) */
const BGM_FADE_IN_SEC = 1;
const BGM_FADE_OUT_SEC = 2;

/** 画面の左に四国めたん、右にずんだもん */
const SIDE: Record<SpeakerId, 'left' | 'right'> = { metan: 'left', zundamon: 'right' };

export function Explainer({ title, lines, tachie, bgm, background, totalFrames }: ExplainerProps) {
  const frame = useCurrentFrame();
  const gap = Math.round(GAP_SEC * FPS);
  // 字幕は、次のセリフが始まるまで残す
  const current = [...lines].reverse().find((l) => l.from <= frame) ?? null;
  const speaking = current && frame < current.from + current.frames ? current : null;

  // 話し手ごとの表情は、その話し手の直前のセリフの表情
  const expressionOf = (id: SpeakerId) =>
    [...lines].reverse().find((l) => l.speaker === id && l.from <= frame + gap)?.expression ?? 'normal';

  return (
    <AbsoluteFill style={{ background: 'linear-gradient(160deg, #fdf6e3 0%, #e8f0fb 100%)', fontFamily: 'sans-serif' }}>
      {/* 背景の画像は、画面いっぱいに広げる(縦横の比が違えば、はみ出た分を切る) */}
      {background && <Img src={staticFile(background)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}

      {/* 題。背景の画像の上でも読めるよう、白い札にのせる */}
      <div
        style={{
          position: 'absolute',
          top: 32,
          left: 48,
          padding: '8px 24px',
          borderRadius: 12,
          background: 'rgba(255,255,255,0.85)',
          fontSize: 40,
          fontWeight: 700,
          color: '#334',
        }}
      >
        {title}
      </div>

      {(Object.keys(SIDE) as SpeakerId[]).map((id) => {
        const active = current?.speaker === id;
        const open = !!speaking && speaking.speaker === id && isMouthOpen(speaking.voice, (frame - speaking.from) / FPS);
        return (
          <Tachie
            key={id}
            id={id}
            side={SIDE[id]}
            active={active}
            expression={expressionOf(id)}
            open={open}
            size={tachie[id]}
          />
        );
      })}

      {current && <Subtitle line={current} />}

      {bgm && (
        <Html5Audio
          src={staticFile(bgm.file)}
          loop
          // 最初の1秒で大きくし、最後の2秒で小さくして消す
          volume={(f) => bgm.volume * Math.max(0, Math.min(1, f / (BGM_FADE_IN_SEC * FPS), (totalFrames - f) / (BGM_FADE_OUT_SEC * FPS)))}
        />
      )}

      {lines.map((l, i) => (
        <Sequence key={i} from={l.from} durationInFrames={l.frames} layout="none">
          <Html5Audio src={staticFile(l.voice.file)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

/** 立ち絵を縮める倍率(PSD の画素 → 画面の画素)。2人とも同じ倍率にする */
const TACHIE_SCALE = 0.8;
/** 頭のてっぺんの位置(画面の上から)。2人ともここにそろえる */
const HEAD_TOP = 290;

function Tachie(props: {
  id: SpeakerId;
  side: 'left' | 'right';
  active: boolean;
  expression: string;
  open: boolean;
  size?: TachieSize;
}) {
  const { id, side, active, expression, open, size } = props;
  const c = CHARACTERS[id];
  const style: React.CSSProperties = {
    position: 'absolute',
    // 頭のてっぺんを2人でそろえ、腰から上を出す。絵の左右の余白のぶん、画面の端に寄せる
    top: HEAD_TOP - (size?.headTop ?? 0) * TACHIE_SCALE,
    [side]: -60,
    height: (size?.height ?? 1650) * TACHIE_SCALE,
    // 話している側をはっきり出す。大きさと位置は変えない(切り替わるたびに絵が動いて見えるため)
    filter: active ? 'none' : 'brightness(0.8) saturate(0.7)',
  };
  if (size) {
    return (
      <div style={style}>
        <Img
          src={staticFile(tachiePath(id, expression, open ? 'open' : 'closed'))}
          // 画面の真ん中(相手の側)を向くように、左右を反転する話し手がいる
          style={{ height: '100%', transform: c.flip ? 'scaleX(-1)' : undefined }}
        />
      </div>
    );
  }
  // 仮の絵(立ち絵の PSD がまだない話し手)
  return (
    <div style={{ ...style, width: 520, height: 900, top: 260, [side]: 40, borderRadius: '260px 260px 40px 40px', background: c.color, display: 'grid', placeItems: 'center' }}>
      <div style={{ textAlign: 'center', color: '#fff' }}>
        <div style={{ fontSize: 56, fontWeight: 700 }}>{c.name}</div>
        <div style={{ fontSize: 28, opacity: 0.9 }}>(仮の絵)</div>
        <div style={{ margin: '40px auto 0', width: 120, height: open ? 70 : 12, borderRadius: 60, background: '#5a1d3a' }} />
      </div>
    </div>
  );
}

function Subtitle({ line }: { line: TimedLine }) {
  const c = CHARACTERS[line.speaker];
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 50,
        transform: 'translateX(-50%)',
        width: 1000,
        padding: '24px 36px',
        background: 'rgba(255,255,255,0.94)',
        border: `6px solid ${c.color}`,
        borderRadius: 24,
        fontSize: 48,
        lineHeight: 1.4,
        fontWeight: 700,
        color: '#222',
      }}
    >
      <div style={{ fontSize: 28, color: c.color, marginBottom: 4 }}>{c.name}</div>
      {line.text}
    </div>
  );
}
