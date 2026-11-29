// Shared interface so orbit and flight cameras are interchangeable.
export interface Camera {
  position(): readonly [number, number, number];
  target():   readonly [number, number, number];
}

export interface OrbitCamera extends Camera {
  theta:  number;
  phi:    number;
  radius: number;
  onDrag(dx: number, dy: number): void;
  onScroll(delta: number): void;
}

const SENSITIVITY = 0.005;
const ZOOM_SPEED  = 0.001;
const MIN_RADIUS  = 1.1;
const MAX_RADIUS  = 8.0;
const MIN_PHI     = 0.05;
const MAX_PHI     = Math.PI - 0.05;

export function createOrbitCamera(
  theta  = 0.5,
  phi    = 1.3,
  radius = 2.5,
  orbitTarget: readonly [number, number, number] = [0, 0, 0],
): OrbitCamera {
  let _theta  = theta;
  let _phi    = phi;
  let _radius = radius;

  return {
    get theta()  { return _theta; },
    get phi()    { return _phi; },
    get radius() { return _radius; },

    position(): readonly [number, number, number] {
      const sinPhi = Math.sin(_phi);
      return [
        orbitTarget[0] + _radius * sinPhi * Math.cos(_theta),
        orbitTarget[1] + _radius * Math.cos(_phi),
        orbitTarget[2] + _radius * sinPhi * Math.sin(_theta),
      ];
    },

    target(): readonly [number, number, number] {
      return orbitTarget;
    },

    onDrag(dx, dy) {
      _theta -= dx * SENSITIVITY;
      _phi    = Math.max(MIN_PHI, Math.min(MAX_PHI, _phi + dy * SENSITIVITY));
    },

    onScroll(delta) {
      _radius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, _radius + delta * ZOOM_SPEED));
    },
  };
}
