import type { MandelbulbRenderer, View } from './renderer.js';
import type { MandelbulbParams } from './params.js';

export interface RenderConfig {
  width:       number;
  height:      number;
  fps:         number;
  duration:    number;   // seconds
  params:      MandelbulbParams;
  samples:     number;   // accumulated samples per frame
  resolveView: (pos: readonly [number, number, number], target: readonly [number, number, number], p: MandelbulbParams) => View;
  // Camera orbits around the fractal during export.
  orbitRadius: number;
  orbitHeight: number;
  orbitTurns:  number;   // full rotations over the duration
  onProgress?: (ratio: number, frame: number, total: number) => void;
}

export const RENDER_PRESETS = {
  '720p':  { width: 1280, height: 720  },
  '1080p': { width: 1920, height: 1080 },
  '4K':    { width: 3840, height: 2160 },
} as const;

// Encode RGBA pixels to PNG using OffscreenCanvas — no library needed.
async function rgbaToPng(pixels: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const oc  = new OffscreenCanvas(width, height);
  const ctx = oc.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  const blob = await oc.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a   = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

// Frame-by-frame render using GPU captureFrame → PNG → MediaRecorder.
// Uses a hidden canvas so the visible canvas keeps running normally.
export async function exportVideo(
  renderer: MandelbulbRenderer,
  config:   RenderConfig,
): Promise<void> {
  const { width, height, fps, duration, params, samples, resolveView, orbitRadius, orbitHeight, orbitTurns } = config;
  const totalFrames = Math.round(duration * fps);

  // Hidden canvas just for MediaRecorder — actual pixels come from captureFrame.
  const offscreen = new OffscreenCanvas(width, height);
  const ctx2d     = offscreen.getContext('2d')!;

  // Check for VP9 support, fall back to VP8.
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm;codecs=vp8';

  // Use a regular canvas for MediaRecorder (OffscreenCanvas.captureStream not widely supported).
  const recCanvas = document.createElement('canvas');
  recCanvas.width  = width;
  recCanvas.height = height;
  recCanvas.style.display = 'none';
  document.body.appendChild(recCanvas);
  const recCtx = recCanvas.getContext('2d')!;

  const stream   = recCanvas.captureStream(0);
  const track    = stream.getVideoTracks()[0] as any;
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
  const chunks:  Blob[] = [];

  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.start();

  const target: readonly [number, number, number] = [0, 0, 0];

  for (let i = 0; i < totalFrames; i++) {
    const angle   = (i / totalFrames) * Math.PI * 2 * orbitTurns;
    const camPos: readonly [number, number, number] = [
      Math.sin(angle) * orbitRadius,
      orbitHeight,
      Math.cos(angle) * orbitRadius,
    ];

    const pixels = await renderer.captureFrame(width, height, resolveView(camPos, target, params), params, samples);

    // Draw pixels onto the recorder canvas.
    const imgData = new ImageData(new Uint8ClampedArray(pixels), width, height);
    recCtx.putImageData(imgData, 0, 0);
    track.requestFrame();

    config.onProgress?.(i / totalFrames, i, totalFrames);

    // Yield so the browser stays responsive.
    await new Promise(r => setTimeout(r, 0));
  }

  recorder.stop();
  await new Promise<void>(r => { recorder.onstop = () => r(); });

  document.body.removeChild(recCanvas);

  const blob = new Blob(chunks, { type: 'video/webm' });
  downloadBlob(blob, `mandelbulb_${width}x${height}.webm`);
}
