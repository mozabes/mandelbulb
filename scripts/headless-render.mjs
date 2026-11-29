/**
 * Headless Mandelbulb renderer.
 * Drives the Vite dev server page in headless Chromium, calls captureFrame()
 * for each frame via CDP, and pipes raw RGBA to ffmpeg for encoding.
 *
 * Usage:
 *   node scripts/headless-render.mjs [options]
 *
 * Options (env vars or defaults):
 *   WIDTH=1280  HEIGHT=720  FPS=24  DURATION=5  TURNS=1  OUT=mandelbulb.webm
 */

import puppeteer from 'puppeteer-core';
import { spawn }  from 'child_process';

const WIDTH    = Number(process.env.WIDTH    ?? 1280);
const HEIGHT   = Number(process.env.HEIGHT   ?? 720);
const FPS      = Number(process.env.FPS      ?? 24);
const DURATION = Number(process.env.DURATION ?? 5);
const TURNS    = Number(process.env.TURNS    ?? 1);
const OUT      = process.env.OUT ?? 'mandelbulb.webm';
const URL      = process.env.URL ?? 'http://localhost:5181/';

const TOTAL = Math.round(DURATION * FPS);

const RENDER_PARAMS = {
  power: 8, maxIter: 256, bailout: 4.0,
  paletteOffset: 0.0, colorScale: 1.0,
  marchSteps: 512, aoSamples: 32, aoRadius: 0.4, shadowSoftness: 16.0,
  lightDirX: 0.6, lightDirY: 0.8, lightDirZ: 0.4,
  ambientStrength: 0.1,
  roughness: 0.5, fillStrength: 0.25,
};

console.log(`Rendering ${WIDTH}×${HEIGHT} @ ${FPS}fps — ${TOTAL} frames → ${OUT}`);

// ─── Browser ───────────────────────────────────────────────

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
    '--disable-vulkan-surface',
    '--ignore-gpu-blocklist',
    `--window-size=${WIDTH},${HEIGHT}`,
  ],
});

const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: HEIGHT });

// Surface any browser-side errors.
page.on('console', m => { if (m.type() === 'error') console.error('[browser]', m.text()); });
page.on('pageerror', e => console.error('[page error]', e.message));

console.log('Loading page…');
await page.goto(URL, { waitUntil: 'networkidle0' });

// Wait until WebGPU + renderer are ready.
try {
  await page.waitForFunction(() => (window).__ygg?.ready === true, { timeout: 15_000 });
} catch {
  console.error('Timed out waiting for __ygg.ready — WebGPU may not be available in this headless environment.');
  await browser.close();
  process.exit(1);
}
console.log('WebGPU ready.');

// Stop the RAF loop — captureFrame uses its own offscreen pipeline
// and must not compete with the display render pass.
await page.evaluate(() => window.__ygg.stopLoop());
// Give any in-flight GPU work a moment to settle.
await new Promise(r => setTimeout(r, 200));

// ─── ffmpeg ────────────────────────────────────────────────

const ff = spawn('ffmpeg', [
  '-y',
  '-f',           'rawvideo',
  '-pixel_format','rgba',
  '-video_size',  `${WIDTH}x${HEIGHT}`,
  '-framerate',   String(FPS),
  '-i',           'pipe:0',
  '-c:v',         'libvpx-vp9',
  '-b:v',         '6M',
  '-pix_fmt',     'yuv420p',
  OUT,
], { stdio: ['pipe', 'inherit', 'inherit'] });

ff.on('error', e => { console.error('ffmpeg error:', e); process.exit(1); });

// ─── Render loop ───────────────────────────────────────────

const ORBIT_RADIUS = 2.5;
const ORBIT_HEIGHT = 0.3;

for (let i = 0; i < TOTAL; i++) {
  const elapsed = i / FPS;
  const angle   = (i / TOTAL) * Math.PI * 2 * TURNS;
  const camPos  = [
    Math.sin(angle) * ORBIT_RADIUS,
    ORBIT_HEIGHT,
    Math.cos(angle) * ORBIT_RADIUS,
  ];

  // Call captureFrame in the browser and return pixel data as a plain array.
  // Each frame transfers WIDTH×HEIGHT×4 bytes over CDP — acceptable for 720p.
  const pixels = await page.evaluate(
    async (w, h, t, pos, params) => {
      const data = await window.__ygg.captureFrame(w, h, t, pos, [0, 0, 0], params);
      // Verify we got real data (not all-zero, which indicates WebGPU failure).
      const sum = data.reduce((acc, v) => acc + v, 0);
      if (sum === 0) throw new Error('captureFrame returned all-zero pixels — WebGPU render failed');
      return Array.from(data);
    },
    WIDTH, HEIGHT, elapsed, camPos, RENDER_PARAMS,
  );

  ff.stdin.write(Buffer.from(pixels));

  const pct = ((i + 1) / TOTAL * 100).toFixed(1);
  process.stdout.write(`\rFrame ${i + 1}/${TOTAL} (${pct}%)`);
}

console.log('\nFinalising…');
ff.stdin.end();
await new Promise((resolve, reject) => {
  ff.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`)));
});

await browser.close();
console.log(`Done → ${OUT}`);
