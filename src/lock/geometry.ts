import * as THREE from "three";
import { ADDITION, Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import {
  BLADE_BOTTOM,
  BLADE_LEN,
  BLADE_TOP,
  BORE_RADIUS,
  CHAMBER_RADIUS,
  CHAMBER_TOP,
  DRIVER_LEN,
  HOUSING_RADIUS,
  KEY_THICKNESS,
  KEYWAY_BOTTOM,
  KEYWAY_HALF_DEPTH,
  KEYWAY_TOP,
  LOCK_HALF_LEN,
  PIN_RADIUS,
  PIN_X,
  PLUG_FACE_X,
  PLUG_RADIUS,
  TIP_PROFILE,
  TOWER_HALF_DEPTH,
  TOWER_TOP,
  keyTop,
} from "./constants";

const evaluator = new Evaluator();
evaluator.attributes = ["position", "normal"];
evaluator.useGroups = false;

const brush = (
  geometry: THREE.BufferGeometry,
  setup?: (b: Brush) => void,
): Brush => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("uv");
  // Bake the transform into the vertices: the CSG result is expressed in the
  // first brush's local space, so every brush must sit at the identity.
  const tmp = new THREE.Object3D();
  setup?.(tmp as unknown as Brush);
  tmp.updateMatrixWorld(true);
  g.applyMatrix4(tmp.matrixWorld);
  const b = new Brush(g);
  b.updateMatrixWorld(true);
  return b;
};

/** Cylinder whose axis runs along X */
const xCylinder = (r: number, x0: number, x1: number, seg = 72) =>
  brush(new THREE.CylinderGeometry(r, r, x1 - x0, seg, 1), (b) => {
    b.rotation.z = Math.PI / 2;
    b.position.x = (x0 + x1) / 2;
  });

/** Cylinder whose axis runs along Y */
const yCylinder = (r: number, x: number, y0: number, y1: number, seg = 40) =>
  brush(new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1), (b) => {
    b.position.set(x, (y0 + y1) / 2, 0);
  });

const box = (
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
) =>
  brush(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (b) => {
    b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  });

const finish = (b: Brush): THREE.BufferGeometry => {
  const g = b.geometry.clone();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
};

let housingCache: THREE.BufferGeometry | null = null;
export const housingGeometry = () => {
  if (housingCache) return housingCache;
  let h: Brush = evaluator.evaluate(
    xCylinder(HOUSING_RADIUS, -LOCK_HALF_LEN, LOCK_HALF_LEN),
    box(-LOCK_HALF_LEN, LOCK_HALF_LEN, 0, TOWER_TOP, -TOWER_HALF_DEPTH, TOWER_HALF_DEPTH),
    ADDITION,
  );
  h = evaluator.evaluate(
    h,
    xCylinder(BORE_RADIUS, -LOCK_HALF_LEN - 0.2, LOCK_HALF_LEN + 0.2),
    SUBTRACTION,
  );
  for (const x of PIN_X) {
    h = evaluator.evaluate(
      h,
      yCylinder(CHAMBER_RADIUS, x, 0, CHAMBER_TOP),
      SUBTRACTION,
    );
  }
  housingCache = finish(h);
  return housingCache;
};

let plugCache: THREE.BufferGeometry | null = null;
export const plugGeometry = () => {
  if (plugCache) return plugCache;
  let p: Brush = evaluator.evaluate(
    xCylinder(PLUG_RADIUS, -LOCK_HALF_LEN, LOCK_HALF_LEN + 0.02),
    xCylinder(1.28, LOCK_HALF_LEN + 0.02, PLUG_FACE_X),
    ADDITION,
  );
  // keyway slot, open at the front face
  p = evaluator.evaluate(
    p,
    box(
      -LOCK_HALF_LEN + 0.08,
      PLUG_FACE_X + 0.3,
      KEYWAY_BOTTOM,
      KEYWAY_TOP,
      -KEYWAY_HALF_DEPTH,
      KEYWAY_HALF_DEPTH,
    ),
    SUBTRACTION,
  );
  for (const x of PIN_X) {
    p = evaluator.evaluate(
      p,
      yCylinder(CHAMBER_RADIUS, x, KEYWAY_TOP - 0.1, PLUG_RADIUS + 0.3),
      SUBTRACTION,
    );
  }
  plugCache = finish(p);
  return plugCache;
};

/** Key pin of length L: pointed tip at y = 0, flat top at y = L */
const keyPinCache = new Map<string, THREE.BufferGeometry>();
export const keyPinGeometry = (L: number) => {
  const k = L.toFixed(3);
  const hit = keyPinCache.get(k);
  if (hit) return hit;
  const r = PIN_RADIUS;
  const pts = TIP_PROFILE.map(([x, y]) => new THREE.Vector2(x, y));
  pts.push(new THREE.Vector2(r, L - 0.03));
  pts.push(new THREE.Vector2(r * 0.85, L));
  pts.push(new THREE.Vector2(0, L));
  const g = new THREE.LatheGeometry(pts, 40);
  keyPinCache.set(k, g);
  return g;
};

/** Driver pin: flat cylinder with small chamfers, bottom at y = 0 */
let driverCache: THREE.BufferGeometry | null = null;
export const driverGeometry = () => {
  if (driverCache) return driverCache;
  const r = PIN_RADIUS;
  const L = DRIVER_LEN;
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(r * 0.85, 0),
    new THREE.Vector2(r, 0.03),
    new THREE.Vector2(r, L - 0.03),
    new THREE.Vector2(r * 0.85, L),
    new THREE.Vector2(0, L),
  ];
  driverCache = new THREE.LatheGeometry(pts, 40);
  return driverCache;
};

/** Helical spring, bottom at y = 0, height 1 (scaled to length later) */
let springCache: THREE.BufferGeometry | null = null;
export const springGeometry = () => {
  if (springCache) return springCache;
  const turns = 5;
  const radius = 0.155;
  class Helix extends THREE.Curve<THREE.Vector3> {
    constructor() {
      super();
    }
    getPoint(t: number, target = new THREE.Vector3()) {
      const a = t * turns * Math.PI * 2;
      return target.set(Math.cos(a) * radius, t, Math.sin(a) * radius);
    }
  }
  springCache = new THREE.TubeGeometry(new Helix(), 320, 0.03, 8, false);
  return springCache;
};

const KEY_BOW_CX = 7.75;
const KEY_BOW_CY = -0.2;
const KEY_BOW_R = 1.25;
export const KEY_TOTAL_LEN = KEY_BOW_CX + KEY_BOW_R;

const keyShape = (cuts: number[]) => {
  const s = new THREE.Shape();
  s.moveTo(0, BLADE_BOTTOM + 0.08);
  s.lineTo(0.08, BLADE_BOTTOM);
  s.lineTo(BLADE_LEN, BLADE_BOTTOM);
  s.lineTo(BLADE_LEN, -0.9);
  const a0 = (-150 * Math.PI) / 180;
  const a1 = (150 * Math.PI) / 180;
  s.lineTo(KEY_BOW_CX + KEY_BOW_R * Math.cos(a0), KEY_BOW_CY + KEY_BOW_R * Math.sin(a0));
  s.absarc(KEY_BOW_CX, KEY_BOW_CY, KEY_BOW_R, a0, a1, false);
  s.lineTo(BLADE_LEN, 0.5);
  s.lineTo(BLADE_LEN, BLADE_TOP);
  const step = 0.01;
  for (let u = BLADE_LEN; u > 0; u -= step) {
    s.lineTo(u, keyTop(cuts, u));
  }
  s.lineTo(0, keyTop(cuts, 0));
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(KEY_BOW_CX + 0.55, KEY_BOW_CY, 0.32, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return s;
};

const keyCache = new Map<string, THREE.BufferGeometry>();
export const keyGeometry = (cuts: number[]) => {
  const k = cuts.join(",");
  const hit = keyCache.get(k);
  if (hit) return hit;
  const bevel = 0.025;
  const g = new THREE.ExtrudeGeometry(keyShape(cuts), {
    depth: KEY_THICKNESS - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 48,
  });
  g.translate(0, 0, -(KEY_THICKNESS - bevel * 2) / 2);
  g.computeVertexNormals();
  keyCache.set(k, g);
  return g;
};
