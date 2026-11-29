export interface MandelbulbParams {
  power:           number;
  maxIter:         number;
  bailout:         number;
  paletteOffset:   number;
  colorScale:      number;
  marchSteps:      number;
  aoSamples:       number;
  aoRadius:        number;
  shadowSoftness:  number;
  lightDirX:       number;
  lightDirY:       number;
  lightDirZ:       number;
  ambientStrength: number;
  roughness:       number;
  fillStrength:    number;
}

export const PREVIEW_PARAMS: MandelbulbParams = {
  power: 8, maxIter: 128, bailout: 4.0,
  paletteOffset: 0.0, colorScale: 1.0,
  marchSteps: 256, aoSamples: 8,  aoRadius: 0.4, shadowSoftness: 8.0,
  lightDirX: 0.6, lightDirY: 0.8, lightDirZ: 0.4,
  ambientStrength: 0.1,
  roughness: 0.6, fillStrength: 0.25,
};

export const RENDER_PARAMS: MandelbulbParams = {
  power: 8, maxIter: 256, bailout: 4.0,
  paletteOffset: 0.0, colorScale: 1.0,
  marchSteps: 512, aoSamples: 32, aoRadius: 0.4, shadowSoftness: 16.0,
  lightDirX: 0.6, lightDirY: 0.8, lightDirZ: 0.4,
  ambientStrength: 0.1,
  roughness: 0.5, fillStrength: 0.25,
};
