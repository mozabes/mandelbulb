import type { Camera } from './camera.js';

type V3 = readonly [number, number, number];

export interface FlightCamera extends Camera {
  onMouseMove(dx: number, dy: number): void;
  /** `surfaceDist` is the distance estimate at the camera; speed scales with it. */
  onKeys(keys: Set<string>, dt: number, surfaceDist: number): void;
  onScroll(delta: number): void;
  setPose(pos: V3, target: V3): void;
}

const MOUSE_SENSITIVITY = 0.002;
const MIN_PITCH = -Math.PI / 2 + 0.01;
const MAX_PITCH =  Math.PI / 2 - 0.01;

export function createFlightCamera(
  startPos: V3 = [0, 0, 2.5],
  startYaw   = Math.PI,   // facing -Z (toward the fractal at origin)
  startPitch = 0,
): FlightCamera {
  let px = startPos[0], py = startPos[1], pz = startPos[2];
  let yaw = startYaw, pitch = startPitch;
  // Fraction of the distance-to-surface travelled per second.
  let speed = 0.8;

  const forward = (): [number, number, number] =>
    [Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
  // Screen-right = forward × worldUp (matches camRight in renderer.ts).
  const right = (): [number, number, number] => [-Math.cos(yaw), 0, Math.sin(yaw)];

  return {
    position() { return [px, py, pz]; },
    target() { const f = forward(); return [px + f[0], py + f[1], pz + f[2]]; },

    setPose(pos, target) {
      [px, py, pz] = pos;
      const dx = target[0] - px, dy = target[1] - py, dz = target[2] - pz;
      yaw   = Math.atan2(dx, dz);
      pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, -Math.atan2(dy, Math.hypot(dx, dz))));
    },

    onMouseMove(dx, dy) {
      yaw  -= dx * MOUSE_SENSITIVITY;
      pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch + dy * MOUSE_SENSITIVITY));
    },

    onKeys(keys, dt, surfaceDist) {
      const f = forward(), r = right();
      const s = speed * Math.max(surfaceDist, 1e-6) * Math.min(dt, 0.1);
      if (keys.has('w') || keys.has('arrowup'))    { px += f[0]*s; py += f[1]*s; pz += f[2]*s; }
      if (keys.has('s') || keys.has('arrowdown'))  { px -= f[0]*s; py -= f[1]*s; pz -= f[2]*s; }
      if (keys.has('a') || keys.has('arrowleft'))  { px -= r[0]*s; pz -= r[2]*s; }
      if (keys.has('d') || keys.has('arrowright')) { px += r[0]*s; pz += r[2]*s; }
      if (keys.has('e') || keys.has(' '))          { py += s; }
      if (keys.has('q') || keys.has('shift'))      { py -= s; }
    },

    onScroll(delta) {
      speed = Math.max(0.05, Math.min(5, speed * Math.exp(-delta * 0.001)));
    },
  };
}
