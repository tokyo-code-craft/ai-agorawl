// 議論の画面を開いたときのカットイン。討論者の2人が向かい合って指さし合う。仕様: docs/04-app/README.md「カットイン」
import { useEffect, useState } from 'react';
import type { Debate, DebaterRole, Positions } from '@agorawl/contract';
import { characterPose, participantModel, prefersReducedMotion } from '../logic';

/** 覆って読み込みを待つ(cover)、再生する(play)、出さない・終わった(off) */
export type CutInPhase = 'cover' | 'play' | 'off';
type Picture = { src: string; name: string };
type Pictures = Record<DebaterRole, Picture | null>;

/** 再生の長さ(ミリ秒)。CSS のアニメーション(styles.css「カットイン」)と合わせる */
const PLAY_MS = 1600;

const initialPhase = (): CutInPhase => (prefersReducedMotion() ? 'off' : 'cover');

/** 絵を読み込む。読み込めなければ null(その側は絵なしで出す) */
function load(p: Picture | null): Promise<Picture | null> {
  if (!p) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(p);
    img.onerror = () => resolve(null);
    img.src = p.src;
  });
}

/** カットインの進み方。議論と絵を読み込んでから再生し、終わったら off にする */
export function useCutIn(debateId: string, debate: Pick<Debate, 'participants'> | null, failed: boolean) {
  const [phase, setPhase] = useState<CutInPhase>(initialPhase);
  const [pictures, setPictures] = useState<Pictures>({ pro: null, con: null });
  const skip = () => setPhase('off');

  // 別の議論に移ったら、最初からやり直す
  useEffect(() => setPhase(initialPhase()), [debateId]);

  // 議論を読み込めなかったときは出さない
  useEffect(() => {
    if (phase === 'cover' && failed) setPhase('off');
  }, [phase, failed]);

  const proModel = debate ? participantModel(debate, 'pro') : null;
  const conModel = debate ? participantModel(debate, 'con') : null;
  useEffect(() => {
    if (phase !== 'cover' || proModel === null || conModel === null) return;
    let cancelled = false;
    Promise.all([load(characterPose(proModel, 'debate')), load(characterPose(conModel, 'debate'))]).then(([pro, con]) => {
      if (cancelled) return;
      // 両方とも絵がなければ出さない
      if (!pro && !con) return setPhase('off');
      setPictures({ pro, con });
      setPhase('play');
    });
    return () => {
      cancelled = true;
    };
  }, [phase, proModel, conModel]);

  useEffect(() => {
    if (phase !== 'play') return;
    const timer = setTimeout(() => setPhase('off'), PLAY_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  // Escキーで飛ばす
  useEffect(() => {
    if (phase === 'off') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPhase('off');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  return { phase, pictures, skip };
}

/** カットインの表示。押すと飛ばす。中身は見出しと同じなので、読み上げからは隠す */
export function CutIn({ phase, pictures, positions, onSkip }: { phase: CutInPhase; pictures: Pictures; positions: Positions | null; onSkip: () => void }) {
  if (phase === 'off') return null;
  return (
    <div className={`cutin ${phase}`} onClick={onSkip} aria-hidden="true">
      {phase === 'play' && positions && (
        <div className="cutin-stage">
          <Side role="pro" picture={pictures.pro} name={positions.pro} />
          <span className="cutin-vs">VS</span>
          <Side role="con" picture={pictures.con} name={positions.con} />
        </div>
      )}
    </div>
  );
}

/** 片側。後攻の絵は左右を反転して(CSS)、先攻と向かい合わせる。絵がなければ立場の札だけ */
function Side({ role, picture, name }: { role: DebaterRole; picture: Picture | null; name: string }) {
  return (
    <div className={`cutin-side ${role}`}>
      {picture && <img className="cutin-img" src={picture.src} alt="" />}
      <span className="cutin-name">{name}</span>
    </div>
  );
}
