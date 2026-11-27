import React from "react";
import * as THREE from "three";
import { COLORS, DRIVER_LEN, PIN_X, RIGHT_CODE, SHEAR_Y, WRONG_PIN } from "../lock/constants";
import {
  HEIGHT,
  LockState,
  P,
  S,
  WIDTH,
  backOut,
  easeInOut,
  easeOut,
  heroCutPoints,
  makeProjector,
  plugToWorld,
  ramp,
} from "../lock/state";

export const FONT = "Google Sans";
const INK = COLORS.ink;

type Pt = [number, number];

/** fade + pop window */
const win = (t: number, a: number, b: number, fadeIn = 0.35, fadeOut = 0.3) => {
  const i = ramp(t, a, a + fadeIn);
  const o = 1 - ramp(t, b - fadeOut, b);
  return { o: Math.min(i, o), pop: backOut(i) };
};

// ---------------------------------------------------------------------------
const Label: React.FC<{
  text: string;
  anchor: Pt;
  box: Pt;
  t: number;
  a: number;
  b: number;
  color?: string;
}> = ({ text, anchor, box, t, a, b, color = "#FFFFFF" }) => {
  const { o, pop } = win(t, a, b);
  if (o <= 0) return null;
  const draw = easeOut(ramp(t, a, a + 0.45));
  const end: Pt = [anchor[0] + (box[0] - anchor[0]) * draw, anchor[1] + (box[1] - anchor[1]) * draw];
  return (
    <>
      <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: o }}>
        <line x1={anchor[0]} y1={anchor[1]} x2={end[0]} y2={end[1]} stroke="#FFFFFF" strokeWidth={9} strokeLinecap="round" />
        <line x1={anchor[0]} y1={anchor[1]} x2={end[0]} y2={end[1]} stroke={INK} strokeWidth={4} strokeLinecap="round" />
        <circle cx={anchor[0]} cy={anchor[1]} r={9 * pop} fill={INK} stroke="#FFFFFF" strokeWidth={3} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: box[0],
          top: box[1],
          translate: "-50% -50%",
          scale: String(Math.max(0, pop)),
          opacity: o,
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 36,
          letterSpacing: 1.5,
          color: INK,
          background: color,
          border: `4px solid ${INK}`,
          borderRadius: 18,
          padding: "8px 20px 10px",
          boxShadow: `0 6px 0 ${INK}`,
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
const Ruler: React.FC<{ s: LockState; proj: (p: THREE.Vector3) => Pt }> = ({ s, proj }) => {
  const t = s.t;
  const a = P("hook2").start - 0.25;
  const fadeOut = 1 - ramp(t, S(2) - 0.75, S(2) - 0.45);
  if (t < a || fadeOut <= 0) return null;
  const pts = heroCutPoints(s.hero.matrix);
  const base0 = proj(new THREE.Vector3(0.45, 0.2, 0.12).applyMatrix4(s.hero.matrix));
  const base1 = proj(new THREE.Vector3(5.45, 0.2, 0.12).applyMatrix4(s.hero.matrix));
  const baseDraw = easeInOut(ramp(t, a, a + 0.5));
  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: fadeOut }}>
      <line
        x1={base0[0]}
        y1={base0[1]}
        x2={base0[0] + (base1[0] - base0[0]) * baseDraw}
        y2={base0[1] + (base1[1] - base0[1]) * baseDraw}
        stroke={INK}
        strokeWidth={4}
        strokeDasharray="14 10"
        strokeLinecap="round"
      />
      {pts.map((p, i) => {
        const f = ramp(t, a + 0.35 + i * 0.16, a + 0.75 + i * 0.16);
        if (f <= 0) return null;
        const top = proj(p.top);
        const bot = proj(p.bottom);
        const yb = top[1] + (bot[1] - top[1]) * easeOut(f);
        const pop = backOut(f);
        return (
          <g key={i}>
            <line x1={top[0]} y1={top[1]} x2={bot[0]} y2={yb} stroke={COLORS.accent} strokeWidth={6} strokeLinecap="round" />
            <circle cx={bot[0]} cy={yb} r={8} fill={COLORS.accent} stroke={INK} strokeWidth={3} />
            <g transform={`translate(${top[0]} ${top[1] - 92}) scale(${Math.max(0, pop)})`}>
              <circle r={36} fill="#FFFFFF" stroke={INK} strokeWidth={4} />
              <text
                y={14}
                textAnchor="middle"
                fontFamily={FONT}
                fontWeight={700}
                fontSize={40}
                fill={INK}
              >
                {RIGHT_CODE[i]}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
};

// ---------------------------------------------------------------------------
const ShearLine: React.FC<{ s: LockState; proj: (p: [number, number, number]) => Pt }> = ({
  s,
  proj,
}) => {
  if (s.shear.amt <= 0) return null;
  const color = s.shear.color === "green" ? COLORS.green : COLORS.red;
  const y = SHEAR_Y + 0.02;
  const a = proj([-3.0, y, 0.02]);
  const b = proj([3.0, y, 0.02]);
  const bx = a[0] + (b[0] - a[0]) * s.shear.draw;
  const by = a[1] + (b[1] - a[1]) * s.shear.draw;
  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: s.shear.amt }}>
      <line x1={a[0]} y1={a[1]} x2={bx} y2={by} stroke="#FFFFFF" strokeWidth={13} strokeLinecap="round" />
      <line
        x1={a[0]}
        y1={a[1]}
        x2={bx}
        y2={by}
        stroke={color}
        strokeWidth={6}
        strokeDasharray="22 12"
        strokeLinecap="round"
      />
    </svg>
  );
};

// ---------------------------------------------------------------------------
const Badge: React.FC<{ at: Pt; f: number; kind: "check" | "cross"; size?: number }> = ({
  at,
  f,
  kind,
  size = 30,
}) => {
  if (f <= 0) return null;
  const pop = Math.max(0, backOut(f));
  const color = kind === "check" ? COLORS.green : COLORS.red;
  return (
    <g transform={`translate(${at[0]} ${at[1]}) scale(${pop})`}>
      <circle r={size} fill={color} stroke={INK} strokeWidth={4} />
      {kind === "check" ? (
        <path
          d={`M ${-size * 0.45} ${size * 0.02} L ${-size * 0.12} ${size * 0.34} L ${size * 0.48} ${-size * 0.3}`}
          stroke="#FFFFFF"
          strokeWidth={size * 0.22}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d={`M ${-size * 0.34} ${-size * 0.34} L ${size * 0.34} ${size * 0.34} M ${size * 0.34} ${-size * 0.34} L ${-size * 0.34} ${size * 0.34}`}
          stroke="#FFFFFF"
          strokeWidth={size * 0.22}
          strokeLinecap="round"
        />
      )}
    </g>
  );
};

const Checks: React.FC<{ s: LockState; proj: (p: [number, number, number]) => Pt }> = ({ s, proj }) => {
  const t = s.t;
  const a = P("right2").start + 0.1;
  const out = 1 - ramp(t, P("right3").end - 0.9, P("right3").end - 0.6);
  if (t < a || out <= 0) return null;
  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: out }}>
      {PIN_X.map((x, i) => {
        const f = ramp(t, a + i * 0.12, a + i * 0.12 + 0.35);
        const p = proj([x, SHEAR_Y + 0.55, 0.3]);
        return <Badge key={i} at={[p[0], p[1] - 0]} f={f} kind="check" size={26} />;
      })}
    </svg>
  );
};

const WrongCallout: React.FC<{ s: LockState; proj: (p: [number, number, number]) => Pt }> = ({
  s,
  proj,
}) => {
  const t = s.t;
  const a = P("wrong2").start + 0.7;
  const out = 1 - ramp(t, S(8) - 0.1, S(8) + 0.25);
  if (t < a || out <= 0) return null;
  const f = ramp(t, a, a + 0.35);
  const x = PIN_X[WRONG_PIN];
  const pinTop = s.keyPinBottom[WRONG_PIN] + s.keyPinLen[WRONG_PIN];
  const lineY = proj([x + 0.5, SHEAR_Y + 0.02, 0.25]);
  const topY = proj([x + 0.5, pinTop, 0.25]);
  const left = proj([x + 0.28, pinTop, 0.25]);
  const draw = easeOut(f);
  const bx = lineY[0] + 22;
  const crossAt = proj([x - 0.5, SHEAR_Y + 0.5, 0.25]);
  return (
    <>
      <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: out }}>
        <line x1={left[0]} y1={topY[1]} x2={bx + 26} y2={topY[1]} stroke={INK} strokeWidth={4} strokeDasharray="8 7" opacity={draw} />
        <path
          d={`M ${bx} ${lineY[1]} L ${bx + 26} ${lineY[1]} L ${bx + 26} ${topY[1]} L ${bx} ${topY[1]}`}
          stroke={INK}
          strokeWidth={5}
          fill="none"
          strokeLinejoin="round"
          opacity={draw}
        />
        <Badge at={crossAt} f={ramp(t, a + 0.2, a + 0.55)} kind="cross" size={38} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: bx + 50,
          top: (lineY[1] + topY[1]) / 2,
          translate: "0 -50%",
          scale: String(Math.max(0, backOut(f))),
          transformOrigin: "left center",
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 48,
          color: INK,
          background: "#FFFFFF",
          border: `4px solid ${INK}`,
          borderRadius: 18,
          padding: "6px 18px 10px",
          boxShadow: `0 6px 0 ${INK}`,
          opacity: out,
          whiteSpace: "nowrap",
        }}
      >
        ≈ 0.5 mm
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
const MathOverlay: React.FC<{ s: LockState; proj: (p: [number, number, number]) => Pt }> = ({
  s,
  proj,
}) => {
  const t = s.t;
  const m1 = P("math1");
  const m2 = P("math2");
  if (t < m1.start) return null;
  const sevens = PIN_X.map((x, i) => {
    const a = m1.start + 0.15 + i * 0.22;
    return { at: proj([x, 3.95, 0]), f: ramp(t, a, a + 0.3) };
  });
  const numF = ramp(t, m2.start + 0.1, m2.start + 1.3);
  const value = Math.round(16807 * easeOut(numF));
  const numIn = ramp(t, m2.start, m2.start + 0.35);
  return (
    <>
      {sevens.map((s7, i) => (
        <React.Fragment key={i}>
          <div
            style={{
              position: "absolute",
              left: s7.at[0],
              top: s7.at[1],
              translate: "-50% -50%",
              scale: String(Math.max(0, backOut(s7.f))),
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: 84,
              color: INK,
            }}
          >
            7
          </div>
          {i < sevens.length - 1 ? (
            <div
              style={{
                position: "absolute",
                left: (s7.at[0] + sevens[i + 1].at[0]) / 2,
                top: (s7.at[1] + sevens[i + 1].at[1]) / 2,
                translate: "-50% -50%",
                opacity: sevens[i + 1].f,
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: 56,
                color: COLORS.accent,
              }}
            >
              ×
            </div>
          ) : null}
        </React.Fragment>
      ))}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 300,
          textAlign: "center",
          opacity: numIn,
          translate: `0 ${(1 - easeOut(numIn)) * 40}px`,
          fontFamily: FONT,
          fontWeight: 700,
          color: INK,
        }}
      >
        <div style={{ fontSize: 190, lineHeight: 1, letterSpacing: -4, fontVariantNumeric: "tabular-nums" }}>
          {value.toLocaleString("en-US")}
        </div>
        <div style={{ fontSize: 56, marginTop: 14, color: INK, opacity: ramp(t, m2.start + 0.6, m2.start + 1.0) }}>
          possible keys
        </div>
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
export const Overlay: React.FC<{ s: LockState }> = ({ s }) => {
  const proj = makeProjector(s.camera);
  const t = s.t;
  const s2 = S(2);
  const s3 = S(3);
  const s4 = S(4);

  const springMid = (i: number): [number, number, number] => {
    const top = s.driverBottom[i] + DRIVER_LEN;
    return [PIN_X[i], (top + 3.0) / 2, 0.17];
  };
  const kp = (i: number) => {
    const p = plugToWorld([PIN_X[i], s.keyPinBottom[i] + s.keyPinLen[i] * 0.55, 0.2], s.plugAngle);
    return proj(p);
  };

  return (
    <>
      <Ruler s={s} proj={proj} />
      <ShearLine s={s} proj={proj} />
      <Checks s={s} proj={proj} />
      <WrongCallout s={s} proj={proj} />
      <MathOverlay s={s} proj={proj} />

      <Label text="HOUSING" anchor={proj([-2.62, 2.8, 0])} box={[300, 500]} t={t} a={s2 + 1.9} b={s3 + 0.2} />
      <Label
        text="PLUG"
        anchor={proj(plugToWorld([-2.62, 0.62, 0], s.plugAngle))}
        box={[300, 1400]}
        t={t}
        a={P("plug2").start - 0.1}
        b={s3 + 0.2}
        color="#FFF3CC"
      />
      <Label text="SPRING" anchor={proj(springMid(4))} box={[800, 480]} t={t} a={P("pins2").start + 0.1} b={s4} />
      <Label
        text="DRIVER PIN"
        anchor={proj([PIN_X[1], s.driverBottom[1] + DRIVER_LEN * 0.5, 0.2])}
        box={[300, 470]}
        t={t}
        a={P("split1").start + 0.5}
        b={P("shear1").start}
        color="#E7E5FF"
      />
      <Label
        text="KEY PIN"
        anchor={kp(1)}
        box={[300, 1410]}
        t={t}
        a={P("split1").start + 0.65}
        b={P("shear1").start}
        color="#FFE4DC"
      />
      <Label
        text="SHEAR LINE"
        anchor={proj([2.62, SHEAR_Y + 0.02, 0])}
        box={[780, 1410]}
        t={t}
        a={P("shear1").start + 0.5}
        b={S(5) + 0.2}
        color="#FFE1E6"
      />
    </>
  );
};
