export type Formula = 'mandelbulb' | 'mandelbox';

export const PALETTES = ['Bronze', 'Spectrum', 'Ice', 'Ember', 'Verdigris', 'Bone'] as const;

export interface MandelbulbParams {
  // Fractal
  formula:   Formula;
  power:     number;   // mandelbulb
  maxIter:   number;
  bailout:   number;
  julia:     boolean;
  juliaX:    number;
  juliaY:    number;
  juliaZ:    number;
  boxScale:  number;   // mandelbox
  boxMinR:   number;
  boxFixedR: number;
  boxFold:   number;

  // Camera
  fov:       number;   // degrees, vertical
  aperture:  number;   // lens radius, world units; 0 = pinhole
  focusDist: number;   // 0 = autofocus on the centre of the frame

  // Light & material
  lightAzimuth:   number;  // degrees
  lightElevation: number;  // degrees
  lightSize:      number;  // degrees, angular radius of the key light
  lightPower:     number;
  ambient:        number;
  aoStrength:     number;
  specular:       number;
  roughness:      number;

  // Colour
  palette:       number;   // index into PALETTES
  paletteOffset: number;
  colorScale:    number;

  // Atmosphere
  fog:  number;
  glow: number;

  // Quality / output
  detail:     number;   // hit threshold in pixels — lower is sharper and slower
  marchSteps: number;
  stepFactor: number;   // DE step multiplier (<1 is safer for high powers)
  exposure:   number;
  maxSamples: number;   // stop accumulating after this many frames
}

export const DEFAULT_PARAMS: MandelbulbParams = {
  formula: 'mandelbulb', power: 8, maxIter: 12, bailout: 2,
  julia: false, juliaX: -0.2, juliaY: 0.6, juliaZ: 0.4,
  boxScale: -1.8, boxMinR: 0.5, boxFixedR: 1.0, boxFold: 1.0,

  fov: 40, aperture: 0, focusDist: 0,

  lightAzimuth: 40, lightElevation: 45, lightSize: 4, lightPower: 2.6,
  ambient: 0.9, aoStrength: 1, specular: 0.8, roughness: 0.35,

  palette: 0, paletteOffset: 0, colorScale: 1.2,

  fog: 0.02, glow: 0.25,

  detail: 1, marchSteps: 300, stepFactor: 0.9, exposure: 1.1, maxSamples: 1024,
};

/** Named starting points. Each overrides only the fields it cares about. */
export const PRESETS: Record<string, Partial<MandelbulbParams>> = {
  'Classic bulb':  {},
  'Julia bulb':    { julia: true, juliaX: -0.2, juliaY: 0.6, juliaZ: 0.4, palette: 2, colorScale: 1.6 },
  'Power 3 bulb':  { power: 3, palette: 4, colorScale: 1.6 },
  'Mandelbox':     { formula: 'mandelbox', boxScale: -1.8, maxIter: 18, palette: 5, colorScale: 0.8, fog: 0.04 },
  'Mandelbox +2':  { formula: 'mandelbox', boxScale: 2.0, maxIter: 18, palette: 3, colorScale: 0.6, fog: 0.05 },
};

/** Radius of a sphere that contains the whole fractal (rays outside it are skipped). */
export function boundRadius(p: MandelbulbParams): number {
  if (p.formula === 'mandelbulb') {
    return p.julia ? 2.0 : (p.power >= 3 ? 1.4 : 2.2);
  }
  const s = Math.abs(p.boxScale);
  if (s <= 1.0001) return 12;
  return Math.min(12, p.boxFold * 2 * (s + 1) / (s - 1) * Math.sqrt(3) * 0.6 + 0.5);
}
