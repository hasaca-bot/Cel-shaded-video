import { Composition } from "remotion";
import { LockExplainer, LockExplainerProps } from "./LockExplainer";
import { DURATION_S, FPS, HEIGHT, WIDTH } from "./lock/state";

const defaultProps: LockExplainerProps = { dpr: 2, lineWidth: 3.2 };

export const MyComposition = () => {
  return (
    <Composition
      id="LockExplainer"
      component={LockExplainer}
      durationInFrames={Math.ceil(DURATION_S * FPS)}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
      defaultProps={defaultProps}
    />
  );
};
