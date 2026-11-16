import { Composition } from 'remotion';
import { FPS } from '../timeline.ts';
import { Explainer, type ExplainerProps } from './Explainer.tsx';

/** 台本と音声は、npm run make が inputProps で渡す。ここの値は Remotion Studio で開いたとき用の空の既定値 */
const EMPTY: ExplainerProps = { title: '', lines: [], totalFrames: FPS, tachie: {}, screens: {} };

export function Root() {
  return (
    <Composition
      id="Explainer"
      component={Explainer}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={FPS}
      defaultProps={EMPTY}
      calculateMetadata={({ props }) => ({ durationInFrames: props.totalFrames })}
    />
  );
}
