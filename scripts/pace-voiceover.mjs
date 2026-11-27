// Adds breathing room between scenes of a voiceover, so the animation for
// each beat has time to land, without cutting or speeding up any speech.
//
//   node scripts/pace-voiceover.mjs <in.mp3> <words.json> <out.mp3> <out-words.json>
//
// Pauses are inserted after the last phrase of a scene (by phrase id), cut at
// the middle of the existing silence between words.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PAUSE_AFTER = {
  hook2: 0.9, // let the ruler numbers sit
  plug3: 0.9, // plug turns and comes back
  pins2: 0.3,
  shear3: 0.6, // blocked jiggle finishes
  key2: 0.4,
  right3: 1.4, // hold the turned plug
  wrong3: 0.8,
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [inAudio, wordsPath, outAudio, outWords] = process.argv.slice(2);
if (!outWords) {
  console.error("usage: node scripts/pace-voiceover.mjs <in.mp3> <words.json> <out.mp3> <out-words.json>");
  process.exit(1);
}

const phrases = JSON.parse(readFileSync(join(root, "script/phrases.json"), "utf8"));
let words = JSON.parse(readFileSync(wordsPath, "utf8"));
if (!Array.isArray(words)) words = words.words;
words = words.filter((w) => !w.type || w.type === "word");

// index of the last transcript word of each phrase (script and transcript match 1:1 here;
// align-timing.mjs handles fuzzy matches later)
const cuts = [];
let wi = 0;
for (const p of phrases) {
  wi += p.text.split(/\s+/).length;
  const pause = PAUSE_AFTER[p.id];
  if (!pause) continue;
  const last = words[wi - 1];
  const next = words[wi];
  if (!last || !next) throw new Error(`phrase ${p.id} could not be located in the transcript`);
  cuts.push({ at: (last.end + next.start) / 2, pause, after: p.id });
}

const probe = (args) => execFileSync("ffprobe", ["-v", "error", ...args, inAudio]).toString().trim();
const [rate, channels] = probe(["-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0"]).split(",");
const layout = channels === "1" ? "mono" : "stereo";

const parts = [];
const inputs = [];
let prev = 0;
cuts.forEach((c, i) => {
  parts.push(`[0]atrim=${prev}:${c.at},asetpts=PTS-STARTPTS[a${i}]`);
  parts.push(`anullsrc=r=${rate}:cl=${layout}:d=${c.pause}[s${i}]`);
  inputs.push(`[a${i}]`, `[s${i}]`);
  prev = c.at;
});
parts.push(`[0]atrim=${prev},asetpts=PTS-STARTPTS[tail]`);
inputs.push("[tail]");
const filter = `${parts.join(";")};${inputs.join("")}concat=n=${inputs.length}:v=0:a=1[out]`;
execFileSync("ffmpeg", [
  "-y", "-loglevel", "error", "-i", inAudio, "-filter_complex", filter,
  "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "192k", outAudio,
]);

const shifted = words.map((w) => {
  const shift = cuts.filter((c) => w.start > c.at).reduce((s, c) => s + c.pause, 0);
  return { ...w, start: +(w.start + shift).toFixed(3), end: +(w.end + shift).toFixed(3) };
});
writeFileSync(outWords, JSON.stringify({ words: shifted }, null, 1) + "\n");
const total = cuts.reduce((s, c) => s + c.pause, 0);
console.log(`inserted ${cuts.length} pauses (+${total.toFixed(1)}s): ${cuts.map((c) => `${c.after}@${c.at.toFixed(2)}`).join(", ")}`);
