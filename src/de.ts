// CPU copies of the distance estimators in shaders/mandelbulb.wgsl. Used for
// autofocus and distance-scaled camera speed, so they only need to agree with
// the GPU on shape, not to the last ulp. Keep the two in sync.
import type { MandelbulbParams } from './params.js';
import { boundRadius } from './params.js';

type V3 = readonly [number, number, number];

function deBulb(px: number, py: number, pz: number, p: MandelbulbParams): number {
  let x = px, y = py, z = pz, dr = 1;
  let r = Math.hypot(x, y, z);
  const [cx, cy, cz] = p.julia ? [p.juliaX, p.juliaY, p.juliaZ] : [px, py, pz];
  const n = p.power;
  for (let i = 0; i < p.maxIter && r <= p.bailout; i++) {
    const theta = Math.acos(Math.max(-1, Math.min(1, z / r))) * n;
    const phi   = Math.atan2(y, x) * n;
    const rn1   = Math.pow(r, n - 1);
    dr = rn1 * n * dr + 1;
    const zr = rn1 * r;
    x = zr * Math.sin(theta) * Math.cos(phi) + cx;
    y = zr * Math.sin(theta) * Math.sin(phi) + cy;
    z = zr * Math.cos(theta) + cz;
    r = Math.hypot(x, y, z);
  }
  return 0.5 * Math.log(Math.max(r, 1)) * r / dr;
}

function deBox(px: number, py: number, pz: number, p: MandelbulbParams): number {
  let x = px, y = py, z = pz, dr = 1;
  const [cx, cy, cz] = p.julia ? [p.juliaX, p.juliaY, p.juliaZ] : [px, py, pz];
  const f = p.boxFold, s = p.boxScale;
  const minR2 = p.boxMinR * p.boxMinR, fixedR2 = p.boxFixedR * p.boxFixedR;
  const fold = (v: number) => Math.max(-f, Math.min(f, v)) * 2 - v;
  for (let i = 0; i < p.maxIter; i++) {
    x = fold(x); y = fold(y); z = fold(z);
    const r2 = x * x + y * y + z * z;
    let k = 1;
    if (r2 < minR2) k = fixedR2 / minR2;
    else if (r2 < fixedR2) k = fixedR2 / r2;
    x *= k; y *= k; z *= k; dr *= k;
    x = x * s + cx; y = y * s + cy; z = z * s + cz;
    dr = dr * Math.abs(s) + 1;
    if (x * x + y * y + z * z > 4096) break;
  }
  return Math.hypot(x, y, z) / Math.abs(dr);
}

export function distanceEstimate(pos: V3, p: MandelbulbParams): number {
  const [x, y, z] = pos;
  // Outside the bounding sphere the DE can be unreliable; the sphere itself is a safe bound.
  const outside = Math.hypot(x, y, z) - boundRadius(p);
  if (outside > 0) return outside + 1e-3;
  return p.formula === 'mandelbox' ? deBox(x, y, z, p) : deBulb(x, y, z, p);
}

/** Distance along the ray to the surface, or null if it escapes. */
export function marchRay(ro: V3, rd: V3, p: MandelbulbParams, maxSteps = 400): number | null {
  let t = 0;
  for (let i = 0; i < maxSteps; i++) {
    const q: V3 = [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t];
    const d = distanceEstimate(q, p);
    if (d < Math.max(1e-6, t * 2e-4)) return t;
    t += d * 0.9;
    if (t > 50) return null;
  }
  return t;
}
