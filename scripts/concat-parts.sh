#!/usr/bin/env bash
# Joins muted frame-range renders (out/part-1.mp4 …) without re-encoding the
# video, then lays the voiceover from src/timing.json on top.
#
#   scripts/concat-parts.sh out/lock-explainer.mp4 out/part-1.mp4 out/part-2.mp4 ...
#
# Render each part with:  npx remotion render LockExplainer out/part-N.mp4 --frames=A-B --muted
set -euo pipefail
cd "$(dirname "$0")/.."
out="$1"
shift
list=$(mktemp)
for p in "$@"; do echo "file '$(realpath "$p")'" >>"$list"; done
audio=$(node -e 'const t=require("./src/timing.json"); process.stdout.write(t.audio ?? "")')
if [ -n "$audio" ]; then
  ffmpeg -y -loglevel error -f concat -safe 0 -i "$list" -i "public/$audio" \
    -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$out"
else
  ffmpeg -y -loglevel error -f concat -safe 0 -i "$list" -c copy -movflags +faststart "$out"
fi
rm -f "$list"
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate,nb_frames -of compact "$out"
