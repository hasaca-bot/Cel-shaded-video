import React from "react";
import { COLORS } from "../lock/constants";
import { PHRASES, easeOut, ramp } from "../lock/state";
import { FONT } from "./Overlay";

const visibleUntil = (i: number) => {
  const p = PHRASES[i];
  const next = PHRASES[i + 1];
  if (!next) return p.end + 3;
  if (next.scene !== p.scene) return Math.min(next.start - 0.1, p.end + 0.6);
  return next.start - 0.04;
};

export const Captions: React.FC<{ t: number }> = ({ t }) => {
  const i = PHRASES.findIndex((p, k) => t >= p.start - 0.08 && t < visibleUntil(k));
  if (i < 0) return null;
  const p = PHRASES[i];
  const words = p.text.split(" ");
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  const dur = p.end - p.start;
  let acc = 0;
  const out = 1 - ramp(t, visibleUntil(i) - 0.12, visibleUntil(i));
  return (
    <div
      style={{
        position: "absolute",
        left: 90,
        right: 90,
        top: 1490,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        columnGap: 16,
        rowGap: 6,
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: 58,
        lineHeight: 1.18,
        color: COLORS.ink,
        textAlign: "center",
        opacity: out,
      }}
    >
      {words.map((w, k) => {
        const at = p.start + (acc / total) * dur * 0.9 - 0.06;
        acc += w.length + 1;
        const f = easeOut(ramp(t, at, at + 0.18));
        const hl = p.hl.includes(w);
        return (
          <span
            key={k}
            style={{
              opacity: 0.18 + 0.82 * f,
              translate: `0 ${(1 - f) * 10}px`,
              padding: hl ? "0 10px 4px" : undefined,
              margin: hl ? "0 -6px" : undefined,
              borderRadius: 12,
              background: hl ? `rgba(255, 196, 61, ${0.7 * f})` : undefined,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};
