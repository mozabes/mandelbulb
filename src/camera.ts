type V3 = readonly [number, number, number];

// Shared interface so orbit and flight cameras are interchangeable.
export interface Camera {
  position(): V3;
  target():   V3;
}

/**
 * Camera basis used by BOTH the shader uniforms (renderer.ts) and CPU picking (main.ts),
 * so screen directions can't drift apart. right = fwd × worldUp, up = right × fwd.
 * Screen ray for NDC (x right, y DOWN, both in [-1,1]):
 *   fwd + right·x·aspect·tan(fov/2) − up·y·tan(fov/2)
 */
export function cameraBasis(pos: V3, target: V3): { fwd: V3; right: V3; up: V3 } {
  let fx = target[0] - pos[0], fy = target[1] - pos[1], fz = target[2] - pos[2];
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  return { fwd: [fx, fy, fz], right: [rx, 0, rz], up: [-rz * fy, rz * fx - rx * fz, rx * fy] };
}

export interface OrbitState { theta: number; phi: number; radius: number; pivot: V3 }

export interface OrbitCamera extends Camera {
  readonly radius: number;
  onDrag(dx: number, dy: number): void;
  onScroll(delta: number): void;
  setRadius(r: number): void;
  /** Orbit around `pivot`, keeping the camera where it is (or at `from` if given). */
  setPivot(pivot: V3, from?: V3): void;
  save(): OrbitState;
  restore(s: OrbitState): void;
}

const SENSITIVITY = 0.005;
const ZOOM_SPEED  = 0.001;   // multiplicative, so zooming feels the same at any distance
// The real limit is the surface, enforced by main.ts. Below ~2e-4, f32 camera
// positions start to quantise and the view jitters.
const MIN_RADIUS  = 2e-4;
const MAX_RADIUS  = 40.0;
const MIN_PHI     = 0.05;
const MAX_PHI     = Math.PI - 0.05;

export function createOrbitCamera(theta = 0.5, phi = 1.3, radius = 3.3, pivot: V3 = [0, 0, 0]): OrbitCamera {
  let _theta = theta, _phi = phi, _radius = radius, _pivot = pivot;
  const clampR = (r: number) => Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, r));

  const cam: OrbitCamera = {
    get radius() { return _radius; },

    position() {
      const s = Math.sin(_phi);
      return [
        _pivot[0] + _radius * s * Math.cos(_theta),
        _pivot[1] + _radius * Math.cos(_phi),
        _pivot[2] + _radius * s * Math.sin(_theta),
      ];
    },

    target() { return _pivot; },

    onDrag(dx, dy) {
      // Grab-the-object: the surface under the cursor follows the drag.
      _theta += dx * SENSITIVITY;
      _phi    = Math.max(MIN_PHI, Math.min(MAX_PHI, _phi - dy * SENSITIVITY));
    },

    onScroll(delta) { _radius = clampR(_radius * Math.exp(delta * ZOOM_SPEED)); },
    setRadius(r)    { _radius = clampR(r); },

    setPivot(p, from = cam.position()) {
      _pivot = p;
      const dx = from[0] - p[0], dy = from[1] - p[1], dz = from[2] - p[2];
      _radius = clampR(Math.hypot(dx, dy, dz));
      _phi    = Math.max(MIN_PHI, Math.min(MAX_PHI, Math.acos(Math.max(-1, Math.min(1, dy / (_radius || 1))))));
      _theta  = Math.atan2(dz, dx);
    },

    save()     { return { theta: _theta, phi: _phi, radius: _radius, pivot: _pivot }; },
    restore(s) { ({ theta: _theta, phi: _phi, radius: _radius, pivot: _pivot } = s); },
  };
  return cam;
}
