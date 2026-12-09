# mandelbulb — Claude Code Context

Parameter-driven fractal SDF explorer and video renderer. A project, not a game: it lived in
`ygg-games/` until 2026-11-29 and was moved out to stand on its own.

Aims for the Mandelbulber / Mandelbulb 3D look (see mandelbulb.com) in real time. Shown as
**ygg-bulb** on the portfolio and docs; the repo keeps the mandelbulb name.

`docs/` is a placeholder docs page (second Vite input, served at `/docs/`, React + ygg-ui).

How it renders:
- `shaders/mandelbulb.wgsl` traces **one jittered sample per pixel per frame** and folds it into a
  running average in an `rgba32float` ping-pong pair (`renderer.ts`, `Target`). Holding the camera
  still converges anti-aliasing, thin-lens DOF, area-light soft shadows and ray-traced sky occlusion.
  Frame 0 (camera moving) uses no jitter and a cheap 5-tap AO so motion stays stable.
- `shaders/present.wgsl` applies exposure, ACES and sRGB to the average.
- Hit threshold scales with pixel footprint (`detail`, in pixels), so detail is always ~1px.
- Formulas: Mandelbulb (power n) and Mandelbox, each with a Julia mode. `boundRadius()` in
  `params.ts` must contain the whole fractal or it gets clipped.
- `src/de.ts` mirrors the WGSL distance estimators on the CPU for autofocus (`focusDist: 0`)
  and distance-scaled flight speed. **Change both together.**
- Any change to camera/params/size resets accumulation (`main.ts` compares a JSON key).
- While the view changes (and for 0.15 s after), one sample is drawn into a smaller preview
  target sized by ygg-engine's `createDynamicResolution`; `present.wgsl` upscales it bilinearly.
- Camera light (`camLight`): an unshadowed lamp on the camera whose reach scales with the DE at
  the camera, so crevices stay lit at every zoom level.
- Orbit: double-click re-pivots on the surface point under the cursor (`pick()`, same ray maths
  as the shader via `cameraBasis()` in `camera.ts`). `orbitMove()` undoes any move that leaves
  less than 3% of the orbit radius of clearance, so the camera never enters the fractal.
- Controls are grab-the-object (orbit) and non-inverted (flight). Verify directions with a
  script against `cameraBasis()` when touching input code.
- Tone mapping stays local (Hill ACES + exact sRGB) rather than ygg-engine's `TONEMAP`.

```bash
npm run dev        # http://localhost:5181
npm run typecheck
npm run build
npm run render     # headless video render (scripts/headless-render.mjs, puppeteer-core)
```

Headless Chromium needs `--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan`
to get the real GPU; without `--use-angle=vulkan` it silently falls back to SwiftShader.

Depends on sibling projects by path: `file:../ygg-engine`, `file:../ygg-animation`,
`file:../ygg-ui`. (`ygg-animation` is listed but not imported: it's a vector-animation format,
not a parameter-keyframe system. A camera fly-by system would live here.) Served statically at `games.mikeobrien.io/mandelbulb/` via
`ygg-platform/scripts/build-static.sh`.

Same conventions as the ygg graphics packages (all rendering raymarched, names kept 1:1 with
the planned Rust port): see `../ygg-games/CLAUDE.md`.
