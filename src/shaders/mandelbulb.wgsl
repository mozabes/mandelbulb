struct Uniforms {
  resolution:      vec2f,   //   0
  time:            f32,     //   8
  _pad0:           f32,     //  12
  camPos:          vec3f,   //  16
  _pad1:           f32,     //  28
  camTarget:       vec3f,   //  32
  _pad2:           f32,     //  44
  power:           f32,     //  48
  maxIter:         f32,     //  52
  bailout:         f32,     //  56
  _pad3:           f32,     //  60
  paletteOffset:   f32,     //  64
  colorScale:      f32,     //  68
  marchSteps:      f32,     //  72
  aoSamples:       f32,     //  76
  aoRadius:        f32,     //  80
  shadowSoftness:  f32,     //  84
  ambientStrength: f32,     //  88
  _pad4:           f32,     //  92
  lightDir:        vec3f,   //  96
  _pad5:           f32,     // 108
  roughness:       f32,     // 112
  fillStrength:    f32,     // 116
  _pad6:           f32,     // 120
  _pad7:           f32,     // 124
};                          // 128 bytes

@group(0) @binding(0) var<uniform> u: Uniforms;

// ─── Vertex ────────────────────────────────────────────────

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0)       uv:  vec2f,
};

@vertex fn vs(@builtin(vertex_index) id: u32) -> VsOut {
  let x = f32(i32(id & 1u)) * 4.0 - 1.0;
  let y = f32(i32(id >> 1u)) * 4.0 - 1.0;
  return VsOut(vec4f(x, y, 0.0, 1.0), vec2f(x, -y) * 0.5 + 0.5);
}

// ─── Orbit data ────────────────────────────────────────────

struct Orbit {
  smooth_t: f32,   // normalised smooth iteration count (0..1)
  trap_a:   f32,   // min distance to origin (point trap)
  trap_b:   f32,   // min |y| — distance to XZ plane
  trap_c:   f32,   // min of |x|,|z| — distance to major vertical axes
}

// ─── Mandelbulb ────────────────────────────────────────────

const ITER_CAP: i32 = 256;

fn bulbZ(z: vec3f, r: f32) -> vec3f {
  let theta = acos(clamp(z.z / r, -1.0, 1.0)) * u.power;
  let phi   = atan2(z.y, z.x) * u.power;
  let zr    = pow(r, u.power);
  return zr * vec3f(sin(theta) * cos(phi),
                    sin(theta) * sin(phi),
                    cos(theta));
}

// Distance estimator — lean, called every march step.
fn de(pos: vec3f, iters: i32) -> f32 {
  var z  = pos;
  var dr = 1.0;
  var r  = 0.0;
  for (var i = 0; i < iters; i++) {
    r = length(z);
    if (r > u.bailout) { break; }
    let zr = pow(r, u.power);
    dr = zr * u.power * dr + 1.0;
    z  = bulbZ(z, r) + pos;
  }
  return 0.5 * log(max(r, 1.0)) * r / dr;
}

fn deFull(pos: vec3f) -> f32 { return de(pos, min(i32(u.maxIter), ITER_CAP)); }
fn deFast(pos: vec3f) -> f32 { return de(pos, min(i32(u.maxIter) / 4 + 8, 32)); }

// Orbit — called once per hit pixel; computes smooth_t AND all trap values
// in a single iteration pass, replacing the separate smoothIter() call.
fn calcOrbit(pos: vec3f) -> Orbit {
  var z      = pos;
  var r      = 0.0;
  var trap_a = 1e6;
  var trap_b = 1e6;
  var trap_c = 1e6;
  let iters  = min(i32(u.maxIter), ITER_CAP);

  for (var i = 0; i < iters; i++) {
    r = length(z);

    // Sample traps before power transform — picks up interesting pre-escape structure.
    trap_a = min(trap_a, r);
    trap_b = min(trap_b, abs(z.y));
    trap_c = min(trap_c, min(abs(z.x), abs(z.z)));

    if (r > u.bailout) {
      let s = (f32(i) + 1.0 - log2(log2(r) / log2(u.bailout))) / f32(iters);
      return Orbit(s, trap_a, trap_b, trap_c);
    }

    z = bulbZ(z, r) + pos;
  }

  return Orbit(1.0, trap_a, trap_b, trap_c);
}

// Tetrahedron normal — epsilon must be well below SURF_DIST.
fn calcNormal(p: vec3f) -> vec3f {
  let e = vec2f(0.00003, -0.00003);
  return normalize(
    e.xyy * deFull(p + e.xyy) +
    e.yyx * deFull(p + e.yyx) +
    e.yxy * deFull(p + e.yxy) +
    e.xxx * deFull(p + e.xxx)
  );
}

// ─── AO ────────────────────────────────────────────────────

fn fibHemisphere(i: u32, total: u32) -> vec3f {
  let t   = (f32(i) + 0.5) / f32(total);
  let inc = acos(1.0 - t);
  let az  = 2.39996323 * f32(i);
  return vec3f(sin(inc) * cos(az), sin(inc) * sin(az), cos(inc));
}

fn tangentFrame(n: vec3f) -> mat3x3f {
  let up = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.x) < 0.9);
  let t  = normalize(cross(up, n));
  return mat3x3f(t, cross(n, t), n);
}

fn calcAO(p: vec3f, n: vec3f) -> f32 {
  let tf      = tangentFrame(n);
  let samples = min(u32(u.aoSamples), 64u);
  var ao      = 0.0;
  for (var i = 0u; i < samples; i++) {
    let dir  = tf * fibHemisphere(i, samples);
    let dist = u.aoRadius * (f32(i) + 1.0) / f32(samples);
    ao += clamp(deFast(p + dir * dist) / dist, 0.0, 1.0);
  }
  return ao / f32(samples);
}

// ─── Lighting ──────────────────────────────────────────────

fn softShadow(ro: vec3f, rd: vec3f) -> f32 {
  var res = 1.0;
  var t   = 0.003;
  for (var i = 0; i < 48; i++) {
    let h = deFast(ro + rd * t);
    if (h < 0.00001) { return 0.0; }
    res = min(res, u.shadowSoftness * h / t);
    t  += h;
    if (t > 3.0 || res < 0.005) { break; }
  }
  return clamp(res, 0.0, 1.0);
}

// GGX specular.
fn ggx(n: vec3f, v: vec3f, l: vec3f, roughness: f32) -> f32 {
  let h    = normalize(v + l);
  let ndh  = max(dot(n, h), 0.0);
  let ndv  = max(dot(n, v), 0.001);
  let ndl  = max(dot(n, l), 0.001);
  let a    = roughness * roughness;
  let a2   = a * a;
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let D    = a2 / (3.14159265 * denom * denom);
  let k    = a * 0.5;
  let G    = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  return clamp(D * G / (4.0 * ndv * ndl), 0.0, 10.0);
}

// ─── Color ─────────────────────────────────────────────────

fn palette(t: f32) -> vec3f {
  let a = vec3f(0.5, 0.5, 0.5);
  let b = vec3f(0.5, 0.5, 0.5);
  let c = vec3f(1.0, 1.0, 1.0);
  let d = vec3f(0.00, 0.33, 0.67);
  return a + b * cos(6.28318 * (c * t + d));
}

// Orbit-trap coloring: each trap drives a different palette offset,
// weighted by proximity. Produces the spatially-rich multi-hue look
// characteristic of high-quality Mandelbulb renders.
fn orbitColor(orbit: Orbit) -> vec3f {
  let base  = u.paletteOffset + u.time * 0.015;

  // Three palette samples at different offsets, each driven by a trap value.
  let col_t = palette(orbit.smooth_t * u.colorScale + base);
  let col_a = palette(orbit.trap_a   * 1.5           + base + 0.33);
  let col_b = palette(orbit.trap_b   * 2.5           + base + 0.67);

  // Weight by closeness to the trap — nearer = more influence.
  let w_t = 1.0;
  let w_a = exp(-orbit.trap_a * 2.5);
  let w_b = exp(-orbit.trap_b * 4.0);
  let sum = w_t + w_a + w_b;

  return (col_t * w_t + col_a * w_a + col_b * w_b) / sum;
}

// ─── Tone mapping ──────────────────────────────────────────

fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
               vec3f(0.0), vec3f(1.0));
}

// ─── Constants ─────────────────────────────────────────────

const BG:         vec3f = vec3f(0.02, 0.012, 0.059);
const MAX_DIST:   f32   = 12.0;
const SURF_DIST:  f32   = 0.00005;
const STEP_OMEGA: f32   = 0.8;
const MIN_STEP:   f32   = 0.000001;

// ─── Fragment ──────────────────────────────────────────────

@fragment fn fs(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = u.resolution.x / u.resolution.y;
  let screen  = vec2f(
    (uv.x - 0.5) * 2.0 * aspect,
    -(uv.y - 0.5) * 2.0,
  );

  let fwd   = normalize(u.camTarget - u.camPos);
  let right = normalize(cross(fwd, vec3f(0.0, 1.0, 0.0)));
  let up    = cross(right, fwd);

  let ro = u.camPos;
  let rd = normalize(fwd + right * screen.x * 0.6 + up * screen.y * 0.6);

  // Bounding sphere early-out.
  let oc   = -ro;
  let tca  = dot(oc, rd);
  let d2   = dot(oc, oc) - tca * tca;
  let BSPH = 1.4;
  if (d2 > BSPH * BSPH) { return vec4f(BG, 1.0); }

  var t    = max(tca - sqrt(max(BSPH * BSPH - d2, 0.0)) - 0.01, 0.0);
  var hit  = false;
  let steps = min(i32(u.marchSteps), 512);
  for (var i = 0; i < steps; i++) {
    let d = deFull(ro + rd * t);
    if (d < SURF_DIST) { hit = true; break; }
    if (t > MAX_DIST)  { break; }
    t += max(d * STEP_OMEGA, MIN_STEP);
  }

  if (!hit) {
    let glow = exp(-length(screen) * 2.0) * 0.08;
    return vec4f(BG + vec3f(0.3, 0.1, 0.6) * glow, 1.0);
  }

  let p     = ro + rd * t;
  let n     = calcNormal(p);
  let orbit = calcOrbit(p);

  // Base color from orbit traps.
  var col = orbitColor(orbit);

  // Primary light.
  let ldir   = normalize(u.lightDir);
  let ndotl  = max(dot(n, ldir), 0.0);
  let toon   = floor(ndotl * 4.0) / 4.0;
  let shadow = softShadow(p + n * 0.001, ldir);

  // Fill light — opposite hemisphere, no shadow, attenuated.
  let fill_dir  = normalize(vec3f(-u.lightDir.x, abs(u.lightDir.y) * 0.4, -u.lightDir.z));
  let fill_ndotl = max(dot(n, fill_dir), 0.0);

  // AO.
  let ao = calcAO(p, n);

  // Diffuse.
  let diffuse = toon * shadow * (1.0 - u.ambientStrength)
              + fill_ndotl * u.fillStrength
              + u.ambientStrength;
  col *= diffuse;
  col *= 0.1 + 0.9 * ao;

  // GGX specular on key light.
  let spec = ggx(n, -rd, ldir, u.roughness) * shadow * ao;
  col += vec3f(0.8, 0.9, 1.0) * spec * 0.3;

  // Rim.
  let rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  col += palette(orbit.smooth_t + u.paletteOffset + 0.5) * rim * 0.3 * ao;

  // Emissive from iteration depth.
  col += orbitColor(orbit) * (1.0 - orbit.smooth_t) * 0.12;

  // Fog.
  col = mix(BG, col, exp(-t * 0.08));

  // Tone map + gamma.
  col = aces(col * 1.3);
  col = pow(col, vec3f(1.0 / 2.2));

  return vec4f(col, 1.0);
}
