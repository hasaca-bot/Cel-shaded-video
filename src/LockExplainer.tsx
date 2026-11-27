import { Audio } from "@remotion/media";
import { loadFont } from "@remotion/fonts";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CelPipeline } from "./lock/CelPipeline";
import { COLORS } from "./lock/constants";
import { LockScene } from "./lock/LockScene";
import { stateAt } from "./lock/state";
import { Captions } from "./overlay/Captions";
import { FONT, Overlay } from "./overlay/Overlay";
import timing from "./timing.json";

loadFont({
  family: FONT,
  url: staticFile("fonts/GoogleSans-Bold.woff2"),
  weight: "700",
});

export type LockExplainerProps = { dpr: number; lineWidth: number };

export const LockExplainer: React.FC<LockExplainerProps> = ({ dpr, lineWidth }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const s = stateAt(frame / fps);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bgBottom,
        backgroundImage: `radial-gradient(rgba(30,42,58,0.07) 2.2px, transparent 2.6px), linear-gradient(180deg, ${COLORS.bgTop} 0%, ${COLORS.bgBottom} 100%)`,
        backgroundSize: "38px 38px, 100% 100%",
        backgroundPosition: "19px 19px, 0 0",
      }}
    >
      <ThreeCanvas
        width={width}
        height={height}
        dpr={dpr}
        flat
        linear
        camera={{ fov: 28, near: 0.5, far: 120, position: [0, 0, 30] }}
        gl={{ antialias: false, alpha: true, stencil: true, preserveDrawingBuffer: true }}
      >
        <LockScene s={s} />
        <CelPipeline camera={s.camera} lineWidth={lineWidth} />
      </ThreeCanvas>
      <Overlay s={s} />
      <Captions t={s.t} />
      {timing.audio ? <Audio src={staticFile(timing.audio)} /> : null}
    </AbsoluteFill>
  );
};
