// Tone-maps the linear HDR accumulation buffer to the display. The buffer may be
// smaller than the screen (dynamic resolution while the camera moves), so it is
// upscaled with a manual bilinear filter (rgba32float isn't filterable in core WebGPU).

struct Present { exposure: f32, screenW: f32, screenH: f32, _p0: f32 };

@group(0) @binding(0) var<uniform> pu: Present;
@group(0) @binding(1) var accum: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  let x = f32(i32(id & 1u)) * 4.0 - 1.0;
  let y = f32(i32(id >> 1u)) * 4.0 - 1.0;
  return vec4f(x, y, 0.0, 1.0);
}

fn fetch(c: vec2i, dims: vec2i) -> vec3f {
  return textureLoad(accum, clamp(c, vec2i(0), dims - 1), 0).rgb;
}

fn bilinear(frag: vec2f) -> vec3f {
  let dims = vec2i(textureDimensions(accum));
  let p    = frag * vec2f(dims) / vec2f(pu.screenW, pu.screenH) - 0.5;
  let i    = vec2i(floor(p));
  let f    = fract(p);
  let a = mix(fetch(i,                dims), fetch(i + vec2i(1, 0), dims), f.x);
  let b = mix(fetch(i + vec2i(0, 1),  dims), fetch(i + vec2i(1, 1), dims), f.x);
  return mix(a, b, f.y);
}

// ACES fitted (Hill), applied in linear space. Kept instead of ygg-engine's TONEMAP
// (Narkowicz fit + gamma 2.2) because it holds saturated highlights better.
fn aces(c: vec3f) -> vec3f {
  let m1 = mat3x3f(0.59719, 0.07600, 0.02840,
                   0.35458, 0.90834, 0.13383,
                   0.04823, 0.01566, 0.83777);
  let m2 = mat3x3f( 1.60475, -0.10208, -0.00327,
                   -0.53108,  1.10813, -0.07276,
                   -0.07367, -0.00605,  1.07602);
  let v = m1 * c;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(m2 * (a / b), vec3f(0.0), vec3f(1.0));
}

fn toSrgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let hdr = bilinear(frag.xy) * pu.exposure;
  // Tiny dither hides banding in the dark background.
  let n = fract(sin(dot(frag.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4f(toSrgb(aces(hdr)) + n / 255.0, 1.0);
}
