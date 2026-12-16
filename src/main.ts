import { initWebGPU, createLoop, fitCanvas, isHeadless, exposeDebug, createDynamicResolution } from 'ygg-engine';
import type { Camera } from './camera.js';
import { cameraBasis, createOrbitCamera } from './camera.js';
import { createFlightCamera } from './flightCamera.js';
import { createMandelbulbRenderer, type View } from './renderer.js';
import { exportVideo, RENDER_PRESETS } from './exportVideo.js';
import { DEFAULT_PARAMS, boundRadius, type MandelbulbParams } from './params.js';
import { distanceEstimate, marchRay } from './de.js';
import { mountUI, paramsRef, setStatus } from './ui/index.js';
import type { RunExport } from './ui/ExportPanel.js';

type V3 = readonly [number, number, number];

const headless = isHeadless();
const canvas = document.getElementById('canvas') as HTMLCanvasElement;

// Headless: never present to the swap chain, only captureFrame() offscreen.
if (headless) { canvas.width = 1; canvas.height = 1; }
const resizeCanvas = headless ? () => false : fitCanvas(canvas, { maxDpr: 2 });
resizeCanvas();

const gpu      = await initWebGPU(canvas);
const loop     = createLoop();
const renderer = createMandelbulbRenderer(gpu);

/** Fill in the derived view data: autofocus distance and distance-to-surface at the camera. */
function resolveView(pos: V3, target: V3, p: MandelbulbParams): View {
  const camDist = distanceEstimate(pos, p);
  if (p.focusDist > 0) return { pos, target, focusDist: p.focusDist, camDist };
  const { fwd } = cameraBasis(pos, target);
  const t = marchRay(pos, fwd, p);
  return { pos, target, focusDist: t ?? Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]), camDist };
}

/** Surface point under a canvas pixel (CSS px), or null. Same ray maths as the shader. */
function pick(cam: Camera, x: number, y: number, p: MandelbulbParams): V3 | null {
  const rect = canvas.getBoundingClientRect();
  const nx = ((x - rect.left) / rect.width) * 2 - 1;
  const ny = ((y - rect.top) / rect.height) * 2 - 1;     // +y = down, as in the shader
  const pos = cam.position();
  const { fwd, right, up } = cameraBasis(pos, cam.target());
  const k = Math.tan(p.fov * Math.PI / 360), aspect = rect.width / rect.height;
  const d = [0, 1, 2].map(i => fwd[i] + right[i] * nx * aspect * k - up[i] * ny * k);
  const l = Math.hypot(d[0], d[1], d[2]);
  const rd: V3 = [d[0] / l, d[1] / l, d[2] / l];
  const t = marchRay(pos, rd, p);
  return t === null ? null : [pos[0] + rd[0] * t, pos[1] + rd[1] * t, pos[2] + rd[2] * t];
}

const runExport: RunExport = async ({ resolution, duration, fps, samples, turns }, onFrame) => {
  await exportVideo(renderer, {
    ...RENDER_PRESETS[resolution], fps, duration, samples,
    params:      { ...paramsRef.current },
    resolveView,
    orbitRadius: 2.5,
    orbitHeight: 0.3,
    orbitTurns:  turns,
    onProgress:  (_ratio, frame, total) => onFrame(frame, total),
  });
};

const orbit  = createOrbitCamera();
const flight = createFlightCamera();
let mode: 'orbit' | 'flight' = 'orbit';
const keys = new Set<string>();

if (!headless) mountUI(DEFAULT_PARAMS, runExport);

/**
 * Apply an orbit move, undoing it if it would put the camera inside (or touching) the
 * fractal. The clearance is relative to the orbit radius so it works at any zoom.
 */
function orbitMove(apply: () => void) {
  const before = orbit.save();
  apply();
  if (distanceEstimate(orbit.position(), paramsRef.current) < orbit.radius * 0.03) orbit.restore(before);
}

// ─── Input ─────────────────────────────────────────────────

let dragging = false, lastX = 0, lastY = 0;

canvas.addEventListener('mousedown', e => {
  if (mode === 'orbit') { dragging = true; lastX = e.clientX; lastY = e.clientY; }
  if (mode === 'flight') canvas.requestPointerLock();
});
window.addEventListener('mouseup', () => { dragging = false; });

window.addEventListener('mousemove', e => {
  if (mode === 'orbit' && dragging) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    orbitMove(() => orbit.onDrag(dx, dy));
    lastX = e.clientX; lastY = e.clientY;
  }
  if (mode === 'flight' && document.pointerLockElement === canvas) {
    flight.onMouseMove(e.movementX, e.movementY);
  }
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (mode === 'orbit') orbitMove(() => orbit.onScroll(e.deltaY));
  else flight.onScroll(e.deltaY);
}, { passive: false });

// Double-click: orbit around the surface point under the cursor (camera stays put).
canvas.addEventListener('dblclick', e => {
  if (mode !== 'orbit') return;
  const hit = pick(orbit, e.clientX, e.clientY, paramsRef.current);
  if (hit) orbit.setPivot(hit);
});

window.addEventListener('keydown', e => {
  // Not while typing a number or picking from a list; a slider that was just moved is fine.
  if ((e.target as HTMLElement).matches?.('input:not([type=range], [type=checkbox]), select')) return;
  keys.add(e.key.toLowerCase());
  if (e.key === 'f' || e.key === 'F') {
    if (mode === 'orbit') {
      flight.setPose(orbit.position(), orbit.target());
      mode = 'flight';
    } else {
      // Back to orbit around whatever is at the centre of the view.
      const pos = flight.position();
      const hit = marchRay(pos, cameraBasis(pos, flight.target()).fwd, paramsRef.current);
      const f = cameraBasis(pos, flight.target()).fwd;
      orbit.setPivot(hit !== null ? [pos[0] + f[0] * hit, pos[1] + f[1] * hit, pos[2] + f[2] * hit] : [0, 0, 0], pos);
      mode = 'orbit';
      document.exitPointerLock();
    }
  }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

// ─── Loop ──────────────────────────────────────────────────

// While the view changes, render one sample at a scale that holds ~50 fps; once it
// has been still for STILL_AFTER seconds, accumulate at full resolution.
const dynres = createDynamicResolution({ scale: 0.5, min: 0.2, max: 1, slowFrame: 1 / 45, fastFrame: 1 / 55 });
const STILL_AFTER = 0.15;

let lastKey = '';
let sinceChange = Infinity;
let lastBound = boundRadius(DEFAULT_PARAMS);
let lastStatus = '';

if (!headless) {
  loop.tick.add((dt) => {
    resizeCanvas();
    const p = paramsRef.current;

    // New fractal size (e.g. bulb -> mandelbox): re-centre and re-frame the orbit.
    const bound = boundRadius(p);
    if (Math.abs(bound - lastBound) > 0.25) {
      orbit.setPivot([0, 0, 0]);
      orbit.setRadius(bound * 2.4);
    }
    lastBound = bound;

    if (mode === 'flight') {
      // Mandelbulber-style: speed scales with distance to the surface.
      flight.onKeys(keys, dt, distanceEstimate(flight.position(), p));
    }
    const cam: Camera = mode === 'orbit' ? orbit : flight;
    const pos = cam.position(), target = cam.target();

    const key = JSON.stringify([pos, target, p, canvas.width, canvas.height]);
    if (key !== lastKey) sinceChange = 0; else sinceChange += dt;
    lastKey = key;
    const moving = sinceChange < STILL_AFTER;
    if (moving) dynres.update(dt);

    const samples = renderer.render(resolveView(pos, target, p), p, { moving, scale: dynres.scale });

    const status = moving
      ? `${mode} · preview ${Math.round(dynres.scale * 100)}%`
      : `${mode} · ${samples >= p.maxSamples ? 'done' : 'sampling'} ${samples}/${p.maxSamples} spp`;
    if (status !== lastStatus) { lastStatus = status; setStatus(status); }
  });
  loop.start();
}

// Hook for scripts/headless-render.mjs.
exposeDebug('__ygg', {
  ready: true,
  defaults: DEFAULT_PARAMS,
  stopLoop: () => loop.stop(),
  captureFrame: (w: number, h: number, camPos: V3, camTarget: V3,
                 p?: Partial<MandelbulbParams>, samples = 64) => {
    const params = { ...DEFAULT_PARAMS, ...p };
    return renderer.captureFrame(w, h, resolveView(camPos, camTarget, params), params, samples);
  },
});
