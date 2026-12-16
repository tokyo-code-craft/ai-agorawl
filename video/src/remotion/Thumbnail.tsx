// サムネイル(静止画)。docs/06-explainer-video/README.md「サムネイル」
import { useEffect, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, Img, staticFile } from 'remotion';
import { CHARACTERS, tachiePath, type SpeakerId } from '../characters.ts';
import type { TachieSize } from './Explainer.tsx';

export type TextColor = 'pro' | 'con' | 'alert';

/** 色を変える区切り。color がなければ濃い灰色 */
export interface TextPart {
  text: string;
  color?: TextColor;
  /** 区切りの左下か右下に小さく添える字(題の下の行で使う)。省ける */
  note?: { text: string; side: 'left' | 'right' };
}

export interface ThumbnailProps extends Record<string, unknown> {
  /** 題の上に小さく出す行。省ける */
  kicker?: TextPart[];
  title: TextPart[];
  subtitle: TextPart[];
  badge: string;
  /** 背景の画像(Remotion の public/ からの道のり)。ないときは既定の色 */
  background?: string;
  /** 真ん中に出す画面の絵(public/ からの道のり)。ないときは出さない */
  screen?: string;
  /** 2人の表情(立ち絵の PNG があるときだけ出す) */
  expressions: Partial<Record<SpeakerId, string>>;
  tachie: Partial<Record<SpeakerId, TachieSize>>;
  /** 字体のファイル(public/ からの道のり)。ないときは日本語の太いゴシック */
  font?: string;
}

const COLORS: Record<TextColor | 'none', string> = { pro: '#c2410c', con: '#1d4ed8', alert: '#dc2626', none: '#1f2328' };
const FALLBACK_FONT = "'Noto Sans JP', 'Yu Gothic', YuGothic, 'Meiryo', sans-serif";
const FONT_NAME = 'ThumbnailTitle';

/** 立ち絵の縮め方と、頭のてっぺんの高さ(2人でそろえる。動画と同じ考え方) */
const TACHIE_SCALE = 520 / 1650;
const HEAD_TOP = 275;
/** 左に四国めたん、右にずんだもん */
const SIDE: Record<SpeakerId, 'left' | 'right'> = { metan: 'left', zundamon: 'right' };
const SIDE_OFFSET = { metan: -60, zundamon: -50 };

function useFont(font: string | undefined) {
  const [handle] = useState(() => (font ? delayRender('字体を読み込む') : null));
  useEffect(() => {
    if (!font || handle === null) return;
    const face = new FontFace(FONT_NAME, `url(${staticFile(font)})`);
    face
      .load()
      .then((f) => document.fonts.add(f))
      .finally(() => continueRender(handle));
  }, [font, handle]);
  // Dela Gothic One は太さが1つしかない。太字を指定すると、ブラウザが太らせて漢字がつぶれる
  return font ? { fontFamily: `'${FONT_NAME}', ${FALLBACK_FONT}`, fontWeight: 400 } : { fontFamily: FALLBACK_FONT, fontWeight: 900 };
}

type FontStyle = ReturnType<typeof useFont>;

function Line({ parts, size, top, font }: { parts: TextPart[]; size: number; top: number; font: FontStyle }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top,
        textAlign: 'center',
        whiteSpace: 'nowrap',
        ...font,
        fontSize: size,
        lineHeight: 1.05,
        paintOrder: 'stroke fill',
        WebkitTextStroke: `${Math.round(size / 8)}px #fff`,
      }}
    >
      {parts.map((p, i) => (
        <span key={i} style={{ color: COLORS[p.color ?? 'none'], position: 'relative' }}>
          {p.text}
          {p.note && <Note note={p.note} size={size} />}
        </span>
      ))}
    </div>
  );
}

export function Thumbnail({ kicker, title, subtitle, badge, background, screen, expressions, tachie, font }: ThumbnailProps) {
  const fontStyle = useFont(font);
  return (
    <AbsoluteFill style={{ background: '#3b2f2a', overflow: 'hidden' }} lang="ja">
      {background && (
        <Img src={staticFile(background)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.75)' }} />
      )}
      {screen && (
        <Img
          src={staticFile(screen)}
          style={{
            position: 'absolute',
            width: 660,
            left: 310,
            top: 268,
            border: '8px solid #fff',
            borderRadius: 12,
            boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
            transform: 'rotate(-2deg)',
          }}
        />
      )}
      {(Object.keys(SIDE) as SpeakerId[]).map((id) => {
        const size = tachie[id];
        if (!size) return null;
        const c = CHARACTERS[id];
        return (
          <Img
            key={id}
            src={staticFile(tachiePath(id, expressions[id] ?? 'normal', 'closed'))}
            style={{
              position: 'absolute',
              height: size.height * TACHIE_SCALE,
              top: HEAD_TOP - size.headTop * TACHIE_SCALE,
              [SIDE[id]]: SIDE_OFFSET[id],
              transform: c.flip ? 'scaleX(-1)' : undefined,
            }}
          />
        );
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: kicker ? 262 : 250, background: 'linear-gradient(rgba(31,35,40,0.93), rgba(31,35,40,0.6))' }} />
      {/* 題の上の小さい行があるときは、3行に詰める */}
      {kicker && <Line parts={kicker} size={44} top={14} font={fontStyle} />}
      <Line parts={title} size={kicker ? 100 : 96} top={kicker ? 66 : 22} font={fontStyle} />
      <Line parts={subtitle} size={kicker ? 60 : 66} top={kicker ? 184 : 142} font={fontStyle} />
      <div
        style={{
          position: 'absolute',
          left: 40,
          bottom: 40,
          transform: 'rotate(-4deg)',
          background: '#facc15',
          color: '#1f2328',
          border: '6px solid #1f2328',
          borderRadius: 14,
          padding: '4px 22px',
          ...fontStyle,
          fontSize: 46,
        }}
      >
        {badge}
      </div>
    </AbsoluteFill>
  );
}

/** 注釈の札のギザギザ(楕円の上に、外と内の点を交互に置いた多角形。clip-path の polygon) */
const BURST = (() => {
  const n = 18;
  const pts: string[] = [];
  for (let k = 0; k < n * 2; k++) {
    const a = (k * Math.PI) / n;
    const r = k % 2 === 0 ? 50 : 41;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%`);
  }
  return `polygon(${pts.join(', ')})`;
})();

/**
 * 区切りの左下か右下に添える注釈。題の字と見分けがつくよう、黄色の小さな字を、黄色の縁の付いたギザギザの黒い札に入れる。
 * 題の字体(Dela Gothic One)にない漢字(「蝕」など)は細い字体で出てしまうので、日本語の太いゴシックで書く
 */
function Note({ note, size }: { note: NonNullable<TextPart['note']>; size: number }) {
  const small = Math.round(size * 0.52);
  return (
    <span
      style={{
        position: 'absolute',
        top: '62%',
        ...(note.side === 'left' ? { right: '62%' } : { left: '72%' }),
        fontFamily: FALLBACK_FONT,
        fontWeight: 700,
        fontSize: small,
        lineHeight: 1.2,
        color: '#facc15',
        padding: `${Math.round(small * 0.75)}px ${Math.round(small * 1.1)}px`,
        WebkitTextStroke: 0,
        whiteSpace: 'nowrap',
        filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))',
      }}
    >
      <span style={{ position: 'absolute', inset: 0, background: '#facc15', clipPath: BURST }} />
      <span style={{ position: 'absolute', inset: 3, background: '#1f2328', clipPath: BURST }} />
      <span style={{ position: 'relative' }}>{note.text}</span>
    </span>
  );
}
