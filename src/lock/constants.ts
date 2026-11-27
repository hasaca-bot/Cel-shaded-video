// World units: 1 unit ≈ 6.35 mm (plug radius of a typical house lock).
// One depth step of 0.08 units ≈ 0.5 mm, close to real key depth increments.

export const PLUG_RADIUS = 1.0;
export const BORE_RADIUS = 1.04; // the visible gap between plug and housing = shear line
export const SHEAR_Y = PLUG_RADIUS;
export const HOUSING_RADIUS = 1.55;
export const LOCK_HALF_LEN = 3.0; // housing spans x ∈ [-3, 3]
export const PLUG_FACE_X = 3.25; // front lip of the plug
export const TOWER_TOP = 3.3;
export const TOWER_HALF_DEPTH = 0.7;
export const CHAMBER_TOP = 3.1;
export const CHAMBER_RADIUS = 0.24;
export const PIN_RADIUS = 0.2;
export const DRIVER_LEN = 0.9;
export const PIN_REST = -0.4; // key pins hang this low with no key in

export const KEYWAY_TOP = 0.25;
export const KEYWAY_BOTTOM = -0.82;
export const KEYWAY_HALF_DEPTH = 0.15;

export const PIN_X = [-2, -1, 0, 1, 2];

// Key geometry (key-local u axis: tip at u = 0, pointing toward -x in the lock)
export const BLADE_TOP = 0.2;
export const BLADE_BOTTOM = -0.72;
export const BLADE_LEN = 6.15; // tip → shoulder
export const KEY_THICKNESS = 0.24;
export const KEY_INSERTED_X = -2.9; // key tip x when fully inserted
export const CUT_U = PIN_X.map((x) => x - KEY_INSERTED_X); // 0.9 … 4.9
export const DEPTH_STEP = 0.08;

// Depth codes 1 (shallow) … 7 (deep)
export const depthToCut = (d: number) => BLADE_TOP - (d - 1) * DEPTH_STEP;

export const RIGHT_CODE = [4, 7, 2, 6, 3];
// Same key with the middle notch cut one step (≈0.5 mm) too shallow
export const WRONG_CODE = [4, 7, 1, 6, 3];
export const WRONG_PIN = 2;

export const RIGHT_CUTS = RIGHT_CODE.map(depthToCut);
export const WRONG_CUTS = WRONG_CODE.map(depthToCut);

// Key pin lengths are chosen so the right key lifts every split to the shear line
export const KEY_PIN_LEN = RIGHT_CUTS.map((c) => SHEAR_Y - c);

const TIP_START = -0.5;
const TIP_SLOPE = 1.27;
const FLANK_SLOPE = 1.4;
const FLAT_HALF = 0.07;

/** Height of the key's top edge at key-local position u */
export const keyTop = (cuts: number[], u: number): number => {
  let h = BLADE_TOP;
  h = Math.min(h, TIP_START + u * TIP_SLOPE);
  for (let i = 0; i < cuts.length; i++) {
    const v = cuts[i] + Math.max(0, Math.abs(u - CUT_U[i]) - FLAT_HALF) * FLANK_SLOPE;
    h = Math.min(h, v);
  }
  return h;
};

// Key pin tip: a pointed, slightly rounded cone (radius offset → height above the point).
// Its 45° flanks are steeper than the key's cut flanks, so the point always
// reaches the bottom of a correct cut.
export const TIP_PROFILE: [number, number][] = [
  [0, 0],
  [0.04, 0.03],
  [0.165, 0.155],
  [0.192, 0.2],
  [0.2, 0.24],
];

const tipAt = (d: number) => {
  const x = Math.abs(d);
  for (let i = 0; i < TIP_PROFILE.length - 1; i++) {
    const [x0, y0] = TIP_PROFILE[i];
    const [x1, y1] = TIP_PROFILE[i + 1];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return TIP_PROFILE[TIP_PROFILE.length - 1][1];
};

/** Lowest point of a key pin resting on the key at key-local position u */
export const pinBottomOnKey = (cuts: number[], u: number) => {
  let b = -Infinity;
  for (let k = -10; k <= 10; k++) {
    const d = (k / 10) * 0.19;
    const uu = u + d;
    if (uu < 0) continue;
    const top = uu > BLADE_LEN ? BLADE_TOP : keyTop(cuts, uu);
    b = Math.max(b, top - tipAt(d));
  }
  return b;
};

export const COLORS = {
  ink: "#1E2A3A",
  bgTop: "#F3F7FB",
  bgBottom: "#FBF5EC",
  housing: "#CFE3F2",
  housingShadow: "#9DBAD8",
  housingCut: "#B9D2EA",
  plug: "#FFE6A8",
  plugShadow: "#EDBB6E",
  plugCut: "#F8D68C",
  keyPin: "#FFB8A6",
  keyPinShadow: "#E7887A",
  driver: "#C3BFF3",
  driverShadow: "#8F89DA",
  spring: "#B7C2CD",
  springShadow: "#7F8E9E",
  key: "#F6D57E",
  keyShadow: "#D9A54C",
  wrongKey: "#DDE5EC",
  wrongKeyShadow: "#9EAFBF",
  red: "#FF4F6A",
  green: "#21B37A",
  accent: "#FF8A3D",
};
