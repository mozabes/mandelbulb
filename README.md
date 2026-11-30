# mandelbulb

Real-time fractal explorer and video renderer on WebGPU, after the Mandelbulber /
Mandelbulb 3D look. Hold the camera still and the image refines progressively (anti-aliasing,
depth of field, soft shadows, ray-traced ambient occlusion); move and it drops to a fast
preview. Formulas: Mandelbulb (power n) and Mandelbox, each with a Julia mode.

Lives at `~/Yggdrasil/Projects/mandelbulb`, private repo [mozabes/mandelbulb](https://github.com/mozabes/mandelbulb). Status: paused.
Chrome/Edge only (WebGPU).

## Running

Needs the sibling repos beside it in `~/Yggdrasil/Projects/`: `ygg-engine` (build it first
with `npm run build`), `ygg-ui` and `ygg-animation`.

```bash
npm install
npm run dev        # http://localhost:5181
npm run typecheck
npm run build      # dist/, served statically at games.mikeobrien.io/mandelbulb/ (parked)
```

## Controls

Two camera modes; **F** switches between them.

| | Orbit (default) | Flight |
|---|---|---|
| Look | Drag to turn the fractal | Click to lock the pointer, then move the mouse |
| Move | Scroll to zoom | W A S D / arrows; E or Space up, Q or Shift down |
| Other | Double-click a surface point to orbit around it | Scroll changes speed. Speed also scales with distance to the surface, so close-ups stay controllable |

Leaving flight orbits around whatever is at the centre of the view. Orbit refuses moves that
would put the camera inside the fractal.

The parameter panel has Fractal, Camera, Light, Material & colour, Atmosphere and Quality
sections. **X** opens the export panel. The status line shows preview scale while moving,
then samples per pixel while refining.

## Rendering video

In the browser (**X**): pick resolution (up to 4K), duration, fps, samples per frame and
orbit turns. It renders frame by frame and records a `.webm` (convert with
`ffmpeg -i file.webm output.mp4`).

Headless, against a running `npm run dev`, piping frames to ffmpeg:

```bash
WIDTH=1920 HEIGHT=1080 FPS=30 DURATION=10 TURNS=1 SPP=256 OUT=bulb.webm npm run render
```

Needs `/usr/bin/chromium` and `ffmpeg`. The script passes `--use-angle=vulkan`; without it
headless Chromium silently falls back to software rendering. Rendered `*.webm` files are
gitignored.

## Layout

- `src/shaders/mandelbulb.wgsl`: the raymarcher. One jittered sample per pixel per frame,
  averaged into a float target.
- `src/shaders/present.wgsl`: exposure, ACES and sRGB on the average; upscales the preview.
- `src/renderer.ts`: GPU targets, accumulation, preview scaling, `captureFrame` for export.
- `src/de.ts`: CPU copy of the distance estimators, for autofocus, picking and flight
  speed. Must match the WGSL.
- `src/params.ts`: parameters and defaults; `boundRadius()` must contain the whole fractal.
- `src/camera.ts`, `src/flightCamera.ts`: orbit and flight cameras.
- `src/ui/`: the React parameter panel (ygg-ui). `src/renderPanel.ts`, `src/exportVideo.ts`:
  in-browser export.
- `scripts/headless-render.mjs`: headless export.

`CLAUDE.md` has the rendering details and the rules for changing them.
