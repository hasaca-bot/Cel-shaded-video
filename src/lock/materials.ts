import * as THREE from "three";

// Colors are passed as raw sRGB numbers and shading happens in that space:
// for flat toon bands this keeps the palette exactly as designed.
export const srgb = (hex: string) =>
  new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);

export const LIGHT_DIR = new THREE.Vector3(-0.45, 0.85, 0.75).normalize();

const clipVertex = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vWorld;
void main() {
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vN = normalize(normalMatrix * normal);
  vViewPos = -mvPosition.xyz;
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
}
`;

const toonFragment = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform float uSpec;
uniform vec3 uFlash;
uniform float uFlashAmt;
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vWorld;
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 l = normalize((viewMatrix * vec4(uLight, 0.0)).xyz);
  vec3 v = normalize(vViewPos);
  float ndl = dot(n, l);
  float w = max(fwidth(ndl), 0.002);
  float lit = smoothstep(0.08 - w, 0.08 + w, ndl);
  float hi = smoothstep(0.72 - w, 0.72 + w, ndl);
  vec3 col = mix(uShadow, uColor, lit);
  col = mix(col, mix(uColor, vec3(1.0), 0.35), hi * 0.7);
  // hard specular blob for metal parts
  vec3 h = normalize(l + v);
  float nh = dot(n, h);
  float ws = max(fwidth(nh), 0.002);
  float spec = smoothstep(0.955 - ws, 0.955 + ws, nh) * uSpec;
  col = mix(col, vec3(1.0), spec * 0.85);
  // flash tint for highlights (red = blocking, green = clear)
  vec3 flashCol = mix(uFlash * 0.82, uFlash, lit);
  col = mix(col, flashCol, uFlashAmt);
  gl_FragColor = vec4(col, 1.0);
}
`;

export type ToonParams = {
  color: string;
  shadow: string;
  spec?: number;
  clip?: THREE.Plane[];
};

export const makeToon = ({ color, shadow, spec = 0, clip }: ToonParams) =>
  new THREE.ShaderMaterial({
    vertexShader: clipVertex,
    fragmentShader: toonFragment,
    uniforms: {
      uColor: { value: srgb(color) },
      uShadow: { value: srgb(shadow) },
      uLight: { value: LIGHT_DIR.clone() },
      uSpec: { value: spec },
      uFlash: { value: srgb("#FF4F6A") },
      uFlashAmt: { value: 0 },
    },
    clipping: Boolean(clip),
    clippingPlanes: clip ?? null,
  });

// ---------------------------------------------------------------------------
// Data pass: view-space normal in rgb, object id in alpha.
const dataFragment = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform float uId;
uniform float uCap;
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vWorld;
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  if (uCap > 0.5) n = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  gl_FragColor = vec4(n * 0.5 + 0.5, uId / 255.0);
}
`;

export const makeData = (id: number, clip?: THREE.Plane[], cap = false) =>
  new THREE.ShaderMaterial({
    vertexShader: clipVertex,
    fragmentShader: dataFragment,
    uniforms: { uId: { value: id }, uCap: { value: cap ? 1 : 0 } },
    clipping: Boolean(clip),
    clippingPlanes: clip ?? null,
  });

// ---------------------------------------------------------------------------
// Cut faces: flat color with world-space diagonal hatching.
const capFragment = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
uniform float uPeriod;
varying vec3 vN;
varying vec3 vViewPos;
varying vec3 vWorld;
void main() {
  #include <clipping_planes_fragment>
  float d = (vWorld.x + vWorld.y) / uPeriod;
  float f = abs(fract(d) - 0.5);
  float aa = fwidth(d) * 1.2;
  float stripe = 1.0 - smoothstep(0.12 - aa, 0.12 + aa, f);
  vec3 col = mix(uColor, uColor * 0.86, stripe);
  gl_FragColor = vec4(col, 1.0);
}
`;

const stencilCapProps = {
  stencilWrite: true,
  stencilRef: 0,
  stencilFunc: THREE.NotEqualStencilFunc,
  stencilFail: THREE.ReplaceStencilOp,
  stencilZFail: THREE.ReplaceStencilOp,
  stencilZPass: THREE.ReplaceStencilOp,
};

export const makeCap = (color: string) => {
  const m = new THREE.ShaderMaterial({
    vertexShader: clipVertex,
    fragmentShader: capFragment,
    uniforms: { uColor: { value: srgb(color) }, uPeriod: { value: 0.22 } },
  });
  Object.assign(m, stencilCapProps);
  return m;
};

export const makeCapData = (id: number) => {
  const m = makeData(id, undefined, true);
  Object.assign(m, stencilCapProps);
  return m;
};

/** Stencil writers: back faces +1, front faces −1 → odd count = inside solid at the cut plane */
export const makeStencilWriter = (side: THREE.Side, clip: THREE.Plane[]) => {
  const m = new THREE.MeshBasicMaterial();
  m.depthWrite = false;
  m.depthTest = false;
  m.colorWrite = false;
  m.stencilWrite = true;
  m.stencilFunc = THREE.AlwaysStencilFunc;
  m.side = side;
  m.clippingPlanes = clip;
  const op =
    side === THREE.BackSide
      ? THREE.IncrementWrapStencilOp
      : THREE.DecrementWrapStencilOp;
  m.stencilFail = op;
  m.stencilZFail = op;
  m.stencilZPass = op;
  return m;
};

// ---------------------------------------------------------------------------
// Composite: toon color + ink lines from id / normal / depth discontinuities.
export const compositeMaterial = () =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: false,
    uniforms: {
      tColor: { value: null },
      tData: { value: null },
      tDepth: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uRadius: { value: 1.4 },
      uInk: { value: srgb("#1E2A3A") },
      uNear: { value: 0.1 },
      uFar: { value: 200 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor;
      uniform sampler2D tData;
      uniform sampler2D tDepth;
      uniform vec2 uRes;
      uniform float uRadius;
      uniform vec3 uInk;
      uniform float uNear;
      uniform float uFar;
      varying vec2 vUv;
      float linZ(float d) {
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
      }
      float idOf(vec4 d) { return floor(d.a * 255.0 + 0.5); }
      float diffOf(vec4 d0, float z0, vec4 d1, float z1) {
        float id0 = idOf(d0);
        float id1 = idOf(d1);
        float e = id0 != id1 ? 1.0 : 0.0;
        if (id0 > 0.5 && id1 > 0.5) {
          vec3 n0 = d0.rgb * 2.0 - 1.0;
          vec3 n1 = d1.rgb * 2.0 - 1.0;
          float nd = 1.0 - dot(normalize(n0), normalize(n1));
          e = max(e, smoothstep(0.18, 0.32, nd));
          float dz = abs(z1 - z0) / min(z0, z1);
          e = max(e, smoothstep(0.012, 0.022, dz));
        }
        return e;
      }
      // An edge only counts if two consecutive samples agree, so a stray
      // one-pixel crack in the CSG mesh can't draw a ring of ink around itself.
      float edgeAt(vec2 uv, vec4 d0, float z0, vec2 dir, vec2 one) {
        vec2 o1 = dir * uRadius * one;
        vec2 o2 = dir * (uRadius + 1.0) * one;
        float e1 = diffOf(d0, z0, texture2D(tData, uv + o1), linZ(texture2D(tDepth, uv + o1).x));
        float e2 = diffOf(d0, z0, texture2D(tData, uv + o2), linZ(texture2D(tDepth, uv + o2).x));
        return min(e1, e2);
      }
      void main() {
        vec2 one = 1.0 / uRes;
        vec4 c = texture2D(tColor, vUv);
        vec4 d0 = texture2D(tData, vUv);
        float z0 = linZ(texture2D(tDepth, vUv).x);
        // despeckle: a pixel that disagrees with four agreeing neighbours is a crack
        vec2 ox = vec2(one.x, 0.0);
        vec2 oy = vec2(0.0, one.y);
        vec4 a1 = texture2D(tData, vUv + ox);
        vec4 a2 = texture2D(tData, vUv - ox);
        vec4 a3 = texture2D(tData, vUv + oy);
        vec4 a4 = texture2D(tData, vUv - oy);
        float za1 = linZ(texture2D(tDepth, vUv + ox).x);
        float za2 = linZ(texture2D(tDepth, vUv - ox).x);
        float za3 = linZ(texture2D(tDepth, vUv + oy).x);
        float za4 = linZ(texture2D(tDepth, vUv - oy).x);
        float i1 = idOf(a1);
        bool sameIds = i1 == idOf(a2) && i1 == idOf(a3) && i1 == idOf(a4);
        float zAvg = (za1 + za2 + za3 + za4) * 0.25;
        float zSpread = max(max(abs(za1 - zAvg), abs(za2 - zAvg)), max(abs(za3 - zAvg), abs(za4 - zAvg)));
        bool idSpeck = sameIds && i1 != idOf(d0);
        bool zSpeck = sameIds && zSpread < 0.01 * zAvg && abs(z0 - zAvg) > 0.03 * zAvg;
        if (idSpeck || zSpeck) {
          d0 = a1;
          z0 = za1;
          c = texture2D(tColor, vUv + ox);
        }
        float e = 0.0;
        e = max(e, edgeAt(vUv, d0, z0, vec2(1.0, 0.0), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(-1.0, 0.0), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(0.0, 1.0), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(0.0, -1.0), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(0.7071, 0.7071), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(-0.7071, -0.7071), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(0.7071, -0.7071), one));
        e = max(e, edgeAt(vUv, d0, z0, vec2(-0.7071, 0.7071), one));
        float a = max(c.a, e);
        vec3 rgb = mix(c.rgb, uInk, e);
        // premultiplied output (canvas is transparent over the CSS background)
        gl_FragColor = vec4(rgb * a, a);
      }
    `,
  });
