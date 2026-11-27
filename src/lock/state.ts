import * as THREE from "three";
import timing from "../timing.json";
import {
  BLADE_LEN,
  BLADE_TOP,
  CHAMBER_TOP,
  CUT_U,
  DRIVER_LEN,
  KEY_INSERTED_X,
  KEY_PIN_LEN,
  KEY_THICKNESS,
  PIN_REST,
  PIN_X,
  RIGHT_CODE,
  RIGHT_CUTS,
  SHEAR_Y,
  WRONG_CUTS,
  WRONG_PIN,
  depthToCut,
  pinBottomOnKey,
} from "./constants";
import type { CameraState } from "./CelPipeline";

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

// ---------------------------------------------------------------------------
// timing helpers
type Phrase = (typeof timing.phrases)[number];
const byId = new Map<string, Phrase>(timing.phrases.map((p) => [p.id, p]));
export const P = (id: string) => {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown phrase ${id}`);
  return p;
};
export const PHRASES: Phrase[] = timing.phrases;
export const DURATION_S: number = timing.duration;

const sceneStarts: number[] = (() => {
  const s: number[] = [0];
  for (let k = 2; k <= 8; k++) {
    const first = timing.phrases.find((p) => p.scene === k);
    if (!first) throw new Error(`scene ${k} has no phrases`);
    s.push(first.start - 0.35);
  }
  return s;
})();
/** start time (s) of scene k (1-based) */
export const S = (k: number) => (k > 8 ? DURATION_S : sceneStarts[k - 1]);

// ---------------------------------------------------------------------------
// easing
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const easeInOut = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;
export const backOut = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
/** damped release: 1 → 0 with a little bounce */
const settle = (x: number) =>
  x >= 1 ? 0 : Math.exp(-5 * x) * Math.cos(x * Math.PI * 2.5);
/** 0 → 1 → 0 bump */
const bump = (t: number, a: number, b: number) => {
  const f = ramp(t, a, b);
  return Math.sin(f * Math.PI);
};
/** plug tries to turn and is stopped */
const jiggle = (t: number, a: number) => {
  const f = (t - a) / 0.85;
  if (f <= 0 || f >= 1) return 0;
  return -0.055 * Math.sin(f * Math.PI * 4) * (1 - f);
};

// ---------------------------------------------------------------------------
// camera keyframes
type Cam = {
  t: number;
  az: number;
  el: number;
  dist: number;
  target: [number, number, number];
  fov?: number;
};

const camKeys = (): Cam[] => {
  const s2 = S(2);
  const s3 = S(3);
  const s5 = S(5);
  const s7 = S(7);
  const s8 = S(8);
  return [
    { t: 0, az: 0.0, el: 0.05, dist: 38, target: [0, -0.1, 0] },
    { t: s2 - 0.5, az: 0.0, el: 0.05, dist: 35.5, target: [0, -0.1, 0] },
    { t: s2 + 0.35, az: 0.72, el: 0.42, dist: 31, target: [0.2, 0.85, 0] },
    { t: s2 + 2.6, az: 0.1, el: 0.09, dist: 29, target: [0.15, 0.85, 0] },
    { t: s3, az: 0.06, el: 0.07, dist: 28.5, target: [0.15, 0.9, 0] },
    { t: P("split1").start - 0.3, az: 0.02, el: 0.06, dist: 27.5, target: [0.1, 0.95, 0] },
    { t: P("split1").start + 1.0, az: 0.0, el: 0.05, dist: 25.5, target: [0.1, 1.0, 0] },
    { t: P("shear3").end, az: 0.0, el: 0.05, dist: 25, target: [0.1, 1.0, 0] },
    { t: s5 + 0.6, az: 0.0, el: 0.05, dist: 29, target: [0.75, 0.8, 0] },
    { t: P("right3").start + 0.6, az: 0.0, el: 0.05, dist: 29, target: [0.75, 0.8, 0] },
    { t: P("right3").start + 2.0, az: 0.62, el: 0.26, dist: 28, target: [0.6, 0.75, 0] },
    { t: s7 + 0.1, az: 0.6, el: 0.25, dist: 28, target: [0.6, 0.75, 0] },
    { t: s7 + 0.9, az: 0.0, el: 0.05, dist: 29, target: [0.75, 0.8, 0] },
    { t: P("wrong2").start - 0.4, az: 0.0, el: 0.05, dist: 29, target: [0.75, 0.8, 0] },
    { t: P("wrong2").start + 0.8, az: 0.0, el: 0.03, dist: 14.5, target: [0.1, 0.25, 0] },
    { t: P("wrong3").end + 0.1, az: 0.0, el: 0.03, dist: 14, target: [0.1, 0.25, 0] },
    { t: s8 + 0.9, az: 0.34, el: 0.2, dist: 30, target: [0.25, 2.25, 0] },
    { t: DURATION_S, az: 0.2, el: 0.17, dist: 29.5, target: [0.25, 2.25, 0] },
  ];
};

let camCache: Cam[] | null = null;
const cameraAt = (t: number): CameraState => {
  camCache ??= camKeys();
  const keys = camCache;
  let a = keys[0];
  let b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (t >= keys[i].t && t <= keys[i + 1].t) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  if (t < keys[0].t) b = a;
  if (t > keys[keys.length - 1].t) a = b;
  const f = a === b ? 0 : easeInOut(ramp(t, a.t, b.t));
  const az = lerp(a.az, b.az, f);
  const el = lerp(a.el, b.el, f);
  const dist = lerp(a.dist, b.dist, f);
  const target: [number, number, number] = [
    lerp(a.target[0], b.target[0], f),
    lerp(a.target[1], b.target[1], f),
    lerp(a.target[2], b.target[2], f),
  ];
  const pos: [number, number, number] = [
    target[0] + dist * Math.sin(az) * Math.cos(el),
    target[1] + dist * Math.sin(el),
    target[2] + dist * Math.cos(az) * Math.cos(el),
  ];
  return { pos, target, fov: lerp(a.fov ?? 28, b.fov ?? 28, f) };
};

// ---------------------------------------------------------------------------
export type Flash = { amt: number; color: "red" | "green" };

export type LockState = {
  t: number;
  camera: CameraState;
  lockScale: number;
  sliceZ: number;
  plugAngle: number;
  pinsScale: number[];
  keyPinLen: number[];
  keyPinBottom: number[];
  driverBottom: number[];
  keyPinFlash: Flash[];
  driverFlash: Flash[];
  key: { visible: boolean; x: number; wrong: boolean };
  hero: { visible: boolean; matrix: THREE.Matrix4 };
  shear: { amt: number; color: "red" | "green" | "ink"; draw: number };
};

const heroMatrix = (t: number) => {
  const s2 = S(2);
  const f = ramp(t, 0, s2);
  const exit = easeIn(ramp(t, s2 - 0.6, s2 + 0.15));
  const m = new THREE.Matrix4();
  const rot = new THREE.Euler(0.16, -0.3 + 0.16 * f, 0.02);
  m.compose(
    new THREE.Vector3(exit * 17, 0.1 + exit * 1.2, 0),
    new THREE.Quaternion().setFromEuler(rot),
    new THREE.Vector3(1, 1, 1),
  );
  // key-local origin is its tip; shift so the key spins about its middle
  m.multiply(new THREE.Matrix4().makeTranslation(-4.5, 0.15, 0));
  return m;
};

export const keyXAt = (t: number): { x: number; wrong: boolean; visible: boolean } => {
  const OUT = 8.5;
  const ins0 = P("key1").start - 0.15;
  const ins1 = P("key2").start + 2.5;
  const s7 = S(7);
  const s8 = S(8);
  if (t < ins0) return { x: 14, wrong: false, visible: false };
  if (t < s7 + 0.55) {
    const f = ramp(t, ins0, ins1);
    return { x: lerp(OUT, KEY_INSERTED_X, Math.sin((f * Math.PI) / 2) * 0.35 + easeInOut(f) * 0.65), wrong: false, visible: true };
  }
  if (t < s7 + 1.1) {
    const f = easeIn(ramp(t, s7 + 0.55, s7 + 1.1));
    return { x: lerp(KEY_INSERTED_X, OUT + 4, f), wrong: false, visible: true };
  }
  if (t < s8) {
    const f = easeOut(ramp(t, s7 + 1.15, s7 + 2.5));
    return { x: lerp(OUT + 3, KEY_INSERTED_X, f), wrong: true, visible: true };
  }
  const f = easeIn(ramp(t, s8 + 0.05, s8 + 0.75));
  return { x: lerp(KEY_INSERTED_X, OUT + 6, f), wrong: true, visible: f < 1 };
};

const plugAngleAt = (t: number) => {
  const turn = -Math.PI / 2;
  let a = 0;
  // S2: free turn (no pins yet)
  const p3 = P("plug3");
  a += turn * easeInOut(ramp(t, p3.start + 0.3, p3.start + 1.3));
  a -= turn * easeInOut(ramp(t, p3.end + 0.1, p3.end + 0.75));
  // S4: blocked attempts
  a += jiggle(t, P("shear3").start - 0.05);
  a += jiggle(t, P("shear3").start + 0.75);
  // S6: right key turns
  const r3 = P("right3");
  a += turn * easeInOut(ramp(t, r3.end - 0.75, r3.end + 0.45));
  a -= turn * easeInOut(ramp(t, S(7) + 0.0, S(7) + 0.5));
  // S7: wrong key blocked
  a += jiggle(t, P("wrong3").start);
  a += jiggle(t, P("wrong3").start + 0.8);
  return a;
};

export const stateAt = (t: number): LockState => {
  const s2 = S(2);
  const s3 = S(3);
  const s8 = S(8);

  const lockScale = backOut(ramp(t, s2 - 0.15, s2 + 0.5));
  const sliceZ = lerp(2.4, 0, easeInOut(ramp(t, s2 + 0.85, s2 + 2.15)));

  const key = keyXAt(t);
  const cuts = key.wrong ? WRONG_CUTS : RIGHT_CUTS;

  // pins appear in S3
  const pinsScale = PIN_X.map((_, i) => {
    const a = s3 + 0.1 + i * 0.16;
    return backOut(ramp(t, a, a + 0.45));
  });

  // S8: every key pin cycles through the seven possible lengths
  const keyPinLen = KEY_PIN_LEN.map((L, i) => {
    const a = P("math1").start + 0.15 + i * 0.22;
    const b = P("math2").start + 1.0 + i * 0.08;
    if (t < a) return L;
    if (t < b) {
      const level = (Math.floor((t - a) / 0.1) + i * 3) % 7;
      return SHEAR_Y - depthToCut(level + 1);
    }
    return L;
  });

  // lift pushes (spring demo in S3, split demo in S4)
  const springPush = (() => {
    const a = P("pins2").start + 0.35;
    const up = easeOut(ramp(t, a, a + 0.3));
    const down = ramp(t, a + 0.55, a + 1.35);
    if (t < a + 0.55) return up * 0.32;
    return 0.32 * settle(down);
  })();
  const splitLift = 0.24 * easeInOut(ramp(t, P("split1").start + 0.5, P("split1").start + 0.9)) -
    0.24 * easeInOut(ramp(t, P("split2").start + 0.2, P("split2").start + 0.7));

  const keyPinBottom: number[] = [];
  const driverBottom: number[] = [];
  PIN_X.forEach((x, i) => {
    let bottom = PIN_REST;
    if (key.visible) {
      const u = x - key.x;
      if (u >= -0.2 && u <= BLADE_LEN) bottom = Math.max(bottom, pinBottomOnKey(cuts, u));
    }
    bottom += springPush;
    keyPinBottom.push(bottom);
    let d = bottom + keyPinLen[i] + splitLift;
    d = Math.min(d, CHAMBER_TOP - 0.28 - DRIVER_LEN);
    driverBottom.push(d);
  });

  // highlights
  const blockedPulse = (t0: number) => bump(t, t0, t0 + 0.85);
  const s4Block = Math.max(
    blockedPulse(P("shear3").start - 0.05),
    blockedPulse(P("shear3").start + 0.75),
    bump(t, P("split2").start + 0.2, P("split3").end) * 0.55,
  );
  const driverFlash: Flash[] = PIN_X.map(() => ({ amt: s4Block * 0.85, color: "red" }));

  const greenStart = P("right2").start;
  const keyPinFlash: Flash[] = PIN_X.map((_, i) => {
    const g = bump(t, greenStart + i * 0.12, greenStart + i * 0.12 + 1.1) * 0.7;
    if (g > 0.001) return { amt: g, color: "green" };
    if (i === WRONG_PIN && key.wrong && t < s8 + 0.3) {
      const on = ramp(t, P("wrong2").start + 0.4, P("wrong2").start + 0.8);
      const pulse = 0.65 + 0.25 * Math.sin((t - P("wrong2").start) * Math.PI * 2.2);
      return { amt: on * pulse * (1 - ramp(t, s8, s8 + 0.3)), color: "red" };
    }
    return { amt: 0, color: "red" };
  });
  PIN_X.forEach((_, i) => {
    const g = bump(t, greenStart + i * 0.12, greenStart + i * 0.12 + 1.1) * 0.7;
    if (g > 0.001) driverFlash[i] = { amt: g, color: "green" };
  });

  // shear line overlay
  const sh1 = P("shear1");
  let shear: LockState["shear"] = { amt: 0, color: "ink", draw: 0 };
  if (t >= sh1.start - 0.1 && t < S(5) + 0.4) {
    shear = {
      amt: 1 - ramp(t, S(5), S(5) + 0.4),
      color: "red",
      draw: easeInOut(ramp(t, sh1.start, sh1.start + 0.9)),
    };
  } else if (t >= P("right1").start && t < S(7) + 0.4) {
    shear = {
      amt: 1 - ramp(t, S(7), S(7) + 0.4),
      color: "green",
      draw: easeInOut(ramp(t, P("right1").start, P("right1").start + 0.8)),
    };
  } else if (t >= P("wrong2").start && t < s8 + 0.3) {
    shear = {
      amt: 1 - ramp(t, s8, s8 + 0.3),
      color: "red",
      draw: easeInOut(ramp(t, P("wrong2").start, P("wrong2").start + 0.6)),
    };
  }

  return {
    t,
    camera: cameraAt(t),
    lockScale,
    sliceZ,
    plugAngle: plugAngleAt(t),
    pinsScale,
    keyPinLen,
    keyPinBottom,
    driverBottom,
    keyPinFlash,
    driverFlash,
    key,
    hero: { visible: t < s2 + 0.2, matrix: heroMatrix(t) },
    shear,
  };
};

// ---------------------------------------------------------------------------
// projection for the 2D overlay
const projCam = new THREE.PerspectiveCamera(28, WIDTH / HEIGHT, 0.5, 120);
export const makeProjector = (c: CameraState) => {
  projCam.fov = c.fov;
  projCam.position.set(...c.pos);
  projCam.up.set(0, 1, 0);
  projCam.lookAt(...c.target);
  projCam.updateProjectionMatrix();
  projCam.updateMatrixWorld();
  const v = new THREE.Vector3();
  return (p: [number, number, number] | THREE.Vector3): [number, number] => {
    if (p instanceof THREE.Vector3) v.copy(p);
    else v.set(...p);
    v.project(projCam);
    return [((v.x + 1) / 2) * WIDTH, ((1 - v.y) / 2) * HEIGHT];
  };
};

/** key cut points in world space for the hero shot ruler */
export const heroCutPoints = (m: THREE.Matrix4) =>
  CUT_U.map((u, i) => ({
    code: RIGHT_CODE[i],
    top: new THREE.Vector3(u, BLADE_TOP, KEY_THICKNESS / 2).applyMatrix4(m),
    bottom: new THREE.Vector3(u, RIGHT_CUTS[i], KEY_THICKNESS / 2).applyMatrix4(m),
  }));

/** rotate a plug-local point by the plug angle (about X) */
export const plugToWorld = (p: [number, number, number], angle: number): THREE.Vector3 =>
  new THREE.Vector3(...p).applyAxisAngle(new THREE.Vector3(1, 0, 0), angle);
