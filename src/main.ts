import { initWebGPU, createLoop } from 'ygg-engine';
import type { Camera } from './camera.js';
import { createOrbitCamera } from './camera.js';
import { createFlightCamera } from './flightCamera.js';
import { createMandelbulbRenderer } from './renderer.js';
import { createRenderPanel } from './renderPanel.js';
import { PREVIEW_PARAMS, RENDER_PARAMS } from './params.js';
import { mountUI, paramsRef } from './ui/index.js';

const isHeadless = navigator.webdriver;
const canvas = document.getElementById('canvas') as HTMLCanvasElement;

// In headless mode keep the swap-chain surface to an absolute minimum —
// we never call render(), only captureFrame() which uses its own offscreen texture.
if (isHeadless) {
  canvas.width  = 1;
  canvas.height = 1;
}

function resizeCanvas() {
  if (isHeadless) return;
  canvas.width  = Math.floor(canvas.clientWidth  * devicePixelRatio);
  canvas.height = Math.floor(canvas.clientHeight * devicePixelRatio);
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const gpu         = await initWebGPU(canvas);
const loop        = createLoop();
const renderer    = createMandelbulbRenderer(gpu);
const renderPanel = isHeadless ? null : createRenderPanel(renderer);

const orbit  = createOrbitCamera();
const flight = createFlightCamera();

let mode: 'orbit' | 'flight' = 'orbit';
const keys = new Set<string>();

if (!isHeadless) mountUI(PREVIEW_PARAMS);

// ─── Input ─────────────────────────────────────────────────

let dragging = false, lastX = 0, lastY = 0;

canvas.addEventListener('mousedown', e => {
  if (mode === 'orbit') { dragging = true; lastX = e.clientX; lastY = e.clientY; }
  if (mode === 'flight') canvas.requestPointerLock();
});
window.addEventListener('mouseup', () => { dragging = false; });

window.addEventListener('mousemove', e => {
  if (mode === 'orbit' && dragging) {
    orbit.onDrag(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX; lastY = e.clientY;
  }
  if (mode === 'flight' && document.pointerLockElement === canvas) {
    flight.onMouseMove(e.movementX, e.movementY);
  }
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  mode === 'orbit' ? orbit.onScroll(e.deltaY) : flight.onScroll(e.deltaY);
}, { passive: false });

window.addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());

  // F — toggle orbit / flight
  if (e.key === 'f' || e.key === 'F') {
    mode = mode === 'orbit' ? 'flight' : 'orbit';
    if (mode !== 'flight') document.exitPointerLock();
    console.info(`Camera: ${mode}`);
  }

  // E — open export panel
  if (e.key === 'e' || e.key === 'E') renderPanel?.toggle();
});

window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

// ─── Loop ──────────────────────────────────────────────────

if (!isHeadless) {
  loop.tick.add((dt, elapsed) => {
    resizeCanvas();
    if (mode === 'flight') flight.onKeys(keys, dt);
    const cam: Camera = mode === 'orbit' ? orbit : flight;
    renderer.render(elapsed, cam.position(), cam.target(), paramsRef.current);
  });
  loop.start();
}

// Expose renderer for headless render script.
(window as any).__ygg = {
  ready: true,
  stopLoop: () => loop.stop(),
  captureFrame: (
    w: number, h: number, elapsed: number,
    camPos: [number,number,number],
    camTarget: [number,number,number],
    p: typeof RENDER_PARAMS,
  ) => renderer.captureFrame(w, h, elapsed, camPos, camTarget, p ?? paramsRef.current),
};
