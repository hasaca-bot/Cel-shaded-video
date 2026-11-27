# Cel-shaded explainer videos

3D explainer reels (1080×1920, 30 fps) with a cel-shaded, light-palette look.
Built with [Remotion](https://www.remotion.dev), three.js / React Three Fiber
and [three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg).

First video: **How a key opens a lock**, the pin tumbler mechanism (`LockExplainer`).

## How the look is made

- **Toon shading**: `src/lock/materials.ts`. A custom shader with three hard
  light bands, a hard specular spot for metal parts, and a flash tint for
  highlights (red = blocked, green = clear).
- **Ink lines**: `src/lock/CelPipeline.tsx` takes over the render loop. It draws
  a color pass and a data pass (view normal, object id, depth), then a
  fullscreen composite inks every id, crease and depth discontinuity. A
  despeckle step removes one-pixel cracks from the CSG meshes.
- **Cutaway**: the housing and plug are CSG solids, clipped by a world-space
  plane. Their cut faces are filled with a hatched cap using the
  stencil-parity trick, so the plug keeps a flat cut face while it rotates.
- **Text**: Google Sans Bold (`public/fonts`, from Google Fonts).

All motion is a pure function of time (`src/lock/state.ts`). Every animation is
keyed to phrase start/end times in `src/timing.json`, so re-timing the
voiceover re-times the whole video.

## Voiceover workflow

The narration lives in `script/voiceover.txt`, split into caption phrases in
`script/phrases.json`.

1. Without audio, `npm run timing:estimate` writes estimated timings.
2. With audio, put the file in `public/` (e.g. `public/voiceover.mp3`). Get
   word timestamps from a transcription (for example ElevenLabs Scribe), then run:

   ```console
   npm run timing:align -- public/voiceover.mp3 words.json
   ```

   This aligns the script to the transcript, sets the audio track and
   resizes the video to fit.
3. Optionally, `node scripts/pace-voiceover.mjs in.mp3 words.json out.mp3 out-words.json`
   first inserts short pauses between scenes, so the animation for each beat
   has time to land. Pause lengths are set in `PAUSE_AFTER`.

The current cut uses ElevenLabs `eleven_v4` (voice "David"). The raw take is in
`public/voiceover.mp3`, the paced version in `public/voiceover-paced.mp3`, and
the Scribe word timestamps in `script/voiceover/`.

## Commands

```console
npm i
npm run dev        # Remotion Studio preview
npm run render     # → out/lock-explainer.mp4
```

On a machine without a GPU (CI, containers), add `--gl=swangle`. If Remotion
can't download its headless browser, add
`--browser-executable=/path/to/chrome-headless-shell`.

## Agent skills

`.claude/skills/` contains Remotion's official agent skills
([remotion-dev/skills](https://github.com/remotion-dev/skills)) for working on
this project with Claude Code.

## License

Remotion is free for individuals and companies of up to 3 people; larger
companies need a [company license](https://www.remotion.dev/docs/license).
