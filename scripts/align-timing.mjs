// Re-times the whole video to a real voiceover.
//
//   node scripts/align-timing.mjs public/voiceover.mp3 words.json
//
// words.json: word timestamps from a transcription of the voiceover, as an
// array of { text, start, end } (seconds) — e.g. ElevenLabs Scribe's `words`
// (entries with type "spacing"/"audio_event" are ignored).
// The script is aligned to the transcript with an edit-distance DP, so a few
// misheard words don't break the timing. Every animation is keyed to phrase
// start/end times, so the visuals follow the voice automatically.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [audioPath, wordsPath] = process.argv.slice(2);
if (!audioPath || !wordsPath) {
  console.error("usage: node scripts/align-timing.mjs <audio in public/> <words.json>");
  process.exit(1);
}

const phrases = JSON.parse(readFileSync(join(root, "script/phrases.json"), "utf8"));
let words = JSON.parse(readFileSync(wordsPath, "utf8"));
if (!Array.isArray(words)) words = words.words;
words = words
  .filter((w) => !w.type || w.type === "word")
  .map((w) => ({ text: w.text ?? w.word, start: +w.start, end: +w.end }));

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// script tokens with phrase index
const script = [];
phrases.forEach((p, pi) =>
  p.text.split(/\s+/).forEach((w) => script.push({ tok: norm(w), pi })),
);
const trans = words.map((w) => norm(w.text));

// edit-distance alignment
const n = script.length;
const m = trans.length;
const D = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
for (let i = 0; i <= n; i++) D[i][0] = i;
for (let j = 0; j <= m; j++) D[0][j] = j;
for (let i = 1; i <= n; i++)
  for (let j = 1; j <= m; j++)
    D[i][j] = Math.min(
      D[i - 1][j - 1] + (script[i - 1].tok === trans[j - 1] ? 0 : 1),
      D[i - 1][j] + 1,
      D[i][j - 1] + 1,
    );
const map = new Array(n).fill(null);
for (let i = n, j = m; i > 0 && j > 0; ) {
  const sub = D[i - 1][j - 1] + (script[i - 1].tok === trans[j - 1] ? 0 : 1);
  if (D[i][j] === sub) {
    map[i - 1] = j - 1;
    i--;
    j--;
  } else if (D[i][j] === D[i - 1][j] + 1) i--;
  else j--;
}
// fill unaligned script tokens from neighbours
for (let i = 0; i < n; i++) {
  if (map[i] !== null) continue;
  let k = i - 1;
  while (k >= 0 && map[k] === null) k--;
  map[i] = k >= 0 ? map[k] : 0;
}

const out = phrases.map((p, pi) => {
  const idx = script.map((s, i) => (s.pi === pi ? i : -1)).filter((i) => i >= 0);
  const first = words[map[idx[0]]];
  const last = words[map[idx[idx.length - 1]]];
  return { ...p, start: +first.start.toFixed(3), end: +Math.max(last.end, first.start + 0.3).toFixed(3) };
});

const audioDur = +execFileSync("ffprobe", [
  "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioPath,
]).toString().trim();
const duration = +(Math.max(audioDur, out[out.length - 1].end) + 1.8).toFixed(3);
const audio = relative(join(root, "public"), audioPath) || basename(audioPath);

writeFileSync(
  join(root, "src/timing.json"),
  JSON.stringify({ source: "voiceover", audio, duration, phrases: out }, null, 2) + "\n",
);
console.log(`aligned ${out.length} phrases to ${audio}, video ${duration}s (edit distance ${D[n][m]})`);
