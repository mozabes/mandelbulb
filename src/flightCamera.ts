import type { Camera } from './camera.js';

export interface FlightCamera extends Camera {
  onMouseMove(dx: number, dy: number): void;
  onKeys(keys: Set<string>, dt: number): void;
  onScroll(delta: number): void;
}

const MOUSE_SENSITIVITY = 0.002;
const MIN_SPEED         = 0.0005;
const MAX_SPEED         = 0.05;
const SPEED_STEP        = 0.0005;

export function createFlightCamera(
  startPos: readonly [number, number, number] = [0, 0, 2.5],
  startYaw   = Math.PI,   // facing -Z (toward the fractal at origin)
  startPitch = 0,
  startSpeed = 0.005,
): FlightCamera {
  let px = startPos[0], py = startPos[1], pz = startPos[2];
  let yaw   = startYaw;
  let pitch = startPitch;
  let speed = startSpeed;

  const MIN_PITCH = -Math.PI / 2 + 0.01;
  const MAX_PITCH =  Math.PI / 2 - 0.01;

  function forward(): [number, number, number] {
    return [
      Math.cos(pitch) * Math.sin(yaw),
     -Math.sin(pitch),
      Math.cos(pitch) * Math.cos(yaw),
    ];
  }

  function right(): [number, number, number] {
    return [Math.cos(yaw), 0, -Math.sin(yaw)];
  }

  return {
    position() { return [px, py, pz]; },

    target() {
      const f = forward();
      return [px + f[0], py + f[1], pz + f[2]];
    },

    onMouseMove(dx, dy) {
      yaw   -= dx * MOUSE_SENSITIVITY;
      pitch  = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch + dy * MOUSE_SENSITIVITY));
    },

    onKeys(keys, dt) {
      const f = forward();
      const r = right();
      const s = speed * dt * 60; // normalise to 60fps feel

      // Forward / back
      if (keys.has('w') || keys.has('arrowup'))   { px += f[0]*s; py += f[1]*s; pz += f[2]*s; }
      if (keys.has('s') || keys.has('arrowdown'))  { px -= f[0]*s; py -= f[1]*s; pz -= f[2]*s; }
      // Strafe
      if (keys.has('a') || keys.has('arrowleft'))  { px -= r[0]*s; pz -= r[2]*s; }
      if (keys.has('d') || keys.has('arrowright')) { px += r[0]*s; pz += r[2]*s; }
      // Vertical
      if (keys.has('e') || keys.has(' '))          { py += s; }
      if (keys.has('q') || keys.has('shift'))      { py -= s; }
    },

    onScroll(delta) {
      speed = Math.max(MIN_SPEED, Math.min(MAX_SPEED, speed + delta * SPEED_STEP * 0.01));
    },
  };
}
