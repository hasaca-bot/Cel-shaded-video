// Writes src/timing.json with estimated phrase timings (no voiceover yet).
// Once a voiceover exists, run scripts/align-timing.mjs instead.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const phrases = JSON.parse(readFileSync(join(root, "script/phrases.json"), "utf8"));

const SEC_PER_WORD = 0.34;
let t = 0.35;
const out = [];
phrases.forEach((p, i) => {
  const words = p.text.split(/\s+/).filter(Boolean);
  const dur = words.length * SEC_PER_WORD + (p.text.match(/,/g)?.length ?? 0) * 0.12;
  out.push({ ...p, start: +t.toFixed(3), end: +(t + dur).toFixed(3) });
  t += dur;
  const next = phrases[i + 1];
  if (!next) return;
  if (next.scene !== p.scene) t += 0.75;
  else if (/[.!?]$/.test(p.text)) t += 0.38;
  else t += 0.14;
});

const duration = +(t + 2.4).toFixed(3);
writeFileSync(
  join(root, "src/timing.json"),
  JSON.stringify({ source: "estimate", audio: null, duration, phrases: out }, null, 2) + "\n",
);
console.log(`estimated duration ${duration}s for ${out.length} phrases`);
