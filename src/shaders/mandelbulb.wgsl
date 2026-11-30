// Progressive path-traced-ish raymarcher in the Mandelbulber / MB3D style.
// Each frame traces ONE jittered sample per pixel (sub-pixel AA, thin-lens DOF,
// area-light soft shadow, cosine-sampled sky occlusion) and folds it into a
// running average held in an rgba32float accumulation texture. present.wgsl
// tone-maps that average to the screen.

struct Uniforms {
  resolution:     vec2f,  frame:      f32,   time:        f32,
  camPos:         vec3f,  fovScale:   f32,   // tan(fov / 2)
  camRight:       vec3f,  aperture:   f32,
  camUp:          vec3f,  focusDist:  f32,
  camFwd:         vec3f,  detail:     f32,   // hit threshold, in pixels
  lightDir:       vec3f,  lightSize:  f32,   // angular radius, radians
  juliaC:         vec3f,  julia:      f32,
  formula:        f32,    power:      f32,   maxIter:     f32,  bailout:   f32,
  boxScale:       f32,    boxMinR2:   f32,   boxFixedR2:  f32,  boxFold:   f32,
  marchSteps:     f32,    boundR:     f32,   palette:     f32,  paletteOffset: f32,
  colorScale:     f32,    lightPower: f32,   ambient:     f32,  aoStrength: f32,
  specular:       f32,    roughness:  f32,   fog:         f32,  glow:      f32,
  stepFactor:     f32,    camLight:   f32,   camDist:     f32,  _p2:       f32,  // camDist = DE at the camera
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var prevAccum: texture_2d<f32>;

// ─── Full-screen triangle ──────────────────────────────────

@vertex fn vs(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  let x = f32(i32(id & 1u)) * 4.0 - 1.0;
  let y = f32(i32(id >> 1u)) * 4.0 - 1.0;
  return vec4f(x, y, 0.0, 1.0);
}

// ─── RNG (PCG) ─────────────────────────────────────────────

var<private> rngState: u32;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand() -> f32 {
  rngState = pcg(rngState);
  return f32(rngState) / 4294967295.0;
}
fn rand2() -> vec2f { return vec2f(rand(), rand()); }

fn concentric(r: vec2f) -> vec2f {   // uniform unit disk
  let a = 6.2831853 * r.x;
  return sqrt(r.y) * vec2f(cos(a), sin(a));
}

fn basis(n: vec3f) -> mat3x3f {
  let s  = select(-1.0, 1.0, n.z >= 0.0);
  let a  = -1.0 / (s + n.z);
  let b  = n.x * n.y * a;
  let t  = vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x);
  let bt = vec3f(b, s + n.y * n.y * a, -n.y);
  return mat3x3f(t, bt, n);
}

fn cosineHemisphere(n: vec3f) -> vec3f {
  let d = concentric(rand2());
  return basis(n) * vec3f(d, sqrt(max(0.0, 1.0 - dot(d, d))));
}

fn coneSample(axis: vec3f, angle: f32) -> vec3f {
  if (angle <= 0.0) { return axis; }
  let r   = rand2();
  let cmax = cos(angle);
  let c   = 1.0 - r.x * (1.0 - cmax);
  let s   = sqrt(max(0.0, 1.0 - c * c));
  let phi = 6.2831853 * r.y;
  return basis(axis) * vec3f(cos(phi) * s, sin(phi) * s, c);
}

// ─── Distance estimators ───────────────────────────────────
// Both return vec2f(distance, orbitTrap). Mirror any change in src/de.ts.

fn deBulb(p: vec3f, iters: i32) -> vec2f {
  var z    = p;
  var dr   = 1.0;
  var r    = length(z);
  var trap = 1e9;
  let c    = select(p, u.juliaC, u.julia > 0.5);
  let n    = u.power;
  for (var i = 0; i < iters; i++) {
    if (r > u.bailout) { break; }
    let theta = acos(clamp(z.z / r, -1.0, 1.0)) * n;
    let phi   = atan2(z.y, z.x) * n;
    let rn1   = pow(r, n - 1.0);
    dr = rn1 * n * dr + 1.0;
    z  = rn1 * r * vec3f(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta)) + c;
    r  = length(z);
    trap = min(trap, r);
  }
  return vec2f(0.5 * log(max(r, 1.0)) * r / dr, trap);
}

fn deBox(p: vec3f, iters: i32) -> vec2f {
  var z    = p;
  var dr   = 1.0;
  var trap = 1e9;
  let c    = select(p, u.juliaC, u.julia > 0.5);
  let s    = u.boxScale;
  for (var i = 0; i < iters; i++) {
    z = clamp(z, vec3f(-u.boxFold), vec3f(u.boxFold)) * 2.0 - z;
    let r2 = dot(z, z);
    if (r2 < u.boxMinR2) {
      let k = u.boxFixedR2 / u.boxMinR2; z *= k; dr *= k;
    } else if (r2 < u.boxFixedR2) {
      let k = u.boxFixedR2 / r2;         z *= k; dr *= k;
    }
    z  = z * s + c;
    dr = dr * abs(s) + 1.0;
    trap = min(trap, r2);
    if (dot(z, z) > 4096.0) { break; }
  }
  return vec2f(length(z) / abs(dr), sqrt(trap));
}

fn deIter(p: vec3f, iters: i32) -> vec2f {
  if (u.formula > 0.5) { return deBox(p, iters); }
  return deBulb(p, iters);
}
fn de(p: vec3f) -> f32       { return deIter(p, i32(u.maxIter)).x; }
fn deTrap(p: vec3f) -> f32   { return deIter(p, i32(u.maxIter)).y; }
// Cheaper DE for secondary rays: same shape at the scales they care about.
fn deLo(p: vec3f) -> f32     { return deIter(p, min(i32(u.maxIter), 12)).x; }

// ─── Marching ──────────────────────────────────────────────

struct Hit { t: f32, hit: bool, steps: f32 };

fn intersectBound(ro: vec3f, rd: vec3f) -> vec2f {   // ray vs bounding sphere
  let b = dot(ro, rd);
  let c = dot(ro, ro) - u.boundR * u.boundR;
  let h = b * b - c;
  if (h < 0.0) { return vec2f(-1.0); }
  let s = sqrt(h);
  return vec2f(-b - s, -b + s);
}

fn march(ro: vec3f, rd: vec3f, pixelAngle: f32) -> Hit {
  let span = intersectBound(ro, rd);
  if (span.y < 0.0) { return Hit(0.0, false, 0.0); }
  var t = max(span.x, 0.0);
  let steps = i32(u.marchSteps);
  for (var i = 0; i < steps; i++) {
    let d   = de(ro + rd * t);
    let eps = max(t * pixelAngle * u.detail, 1e-6);
    if (d < eps) { return Hit(t, true, f32(i)); }
    t += d * u.stepFactor;
    if (t > span.y) { return Hit(t, false, f32(i)); }
  }
  return Hit(t, false, f32(steps));
}

// Binary visibility along a direction (shadow / sky occlusion rays).
fn occluded(ro: vec3f, rd: vec3f, eps: f32, maxT: f32) -> bool {
  var t = eps * 4.0;
  for (var i = 0; i < 96; i++) {
    let d = deLo(ro + rd * t);
    if (d < eps) { return true; }
    t += d;
    if (t > maxT) { return false; }
  }
  return false;
}

fn calcNormal(p: vec3f, eps: f32) -> vec3f {
  let h = max(eps * 0.5, 1e-6);
  let k = vec2f(1.0, -1.0);
  return normalize(
    k.xyy * de(p + k.xyy * h) +
    k.yyx * de(p + k.yyx * h) +
    k.yxy * de(p + k.yxy * h) +
    k.xxx * de(p + k.xxx * h));
}

// Classic 5-tap AO along the normal: smooth, used while the camera moves.
fn fastAO(p: vec3f, n: vec3f, eps: f32) -> f32 {
  var occ = 0.0;
  var w   = 1.0;
  let base = max(eps * 8.0, 0.002);
  for (var i = 1; i <= 5; i++) {
    let h = base * f32(i * i);
    occ += w * (h - deLo(p + n * h)) / h;
    w *= 0.6;
  }
  return clamp(1.0 - occ * 0.45, 0.0, 1.0);
}

// ─── Colour ────────────────────────────────────────────────

fn cosPalette(t: f32, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec3f {
  return a + b * cos(6.2831853 * (c * t + d));
}

fn palette(t: f32) -> vec3f {
  let p = i32(u.palette);
  switch p {
    case 1:  { return cosPalette(t, vec3f(0.55),              vec3f(0.30),              vec3f(1.0),           vec3f(0.00, 0.33, 0.67)); } // Spectrum
    case 2:  { return cosPalette(t, vec3f(0.55, 0.62, 0.70),  vec3f(0.35, 0.30, 0.28),  vec3f(1.0),           vec3f(0.55, 0.60, 0.65)); } // Ice
    case 3:  { return cosPalette(t, vec3f(0.52, 0.34, 0.24),  vec3f(0.36, 0.24, 0.16),  vec3f(1.0, 1.0, 0.5), vec3f(0.00, 0.12, 0.22)); } // Ember
    case 4:  { return cosPalette(t, vec3f(0.38, 0.50, 0.44),  vec3f(0.30, 0.32, 0.26),  vec3f(1.0),           vec3f(0.30, 0.20, 0.10)); } // Verdigris
    case 5:  { return cosPalette(t, vec3f(0.62),              vec3f(0.30),              vec3f(1.0),           vec3f(0.0));              } // Bone
    default: { return cosPalette(t, vec3f(0.55, 0.42, 0.30),  vec3f(0.40, 0.30, 0.20),  vec3f(1.0),           vec3f(0.00, 0.10, 0.20)); } // Bronze
  }
}

fn skyColor(d: vec3f) -> vec3f {
  let h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  return mix(vec3f(0.10, 0.09, 0.12), vec3f(0.45, 0.55, 0.75), h);
}

fn background(rd: vec3f) -> vec3f {
  let h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  return mix(vec3f(0.006, 0.005, 0.012), vec3f(0.03, 0.035, 0.06), h);
}

fn fresnelSchlick(c: f32, f0: f32) -> f32 { return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }

fn ggxSpec(n: vec3f, v: vec3f, l: vec3f, rough: f32) -> f32 {
  let h   = normalize(v + l);
  let ndh = max(dot(n, h), 0.0);
  let ndv = max(dot(n, v), 1e-3);
  let ndl = max(dot(n, l), 1e-3);
  let a   = max(rough * rough, 0.002);
  let a2  = a * a;
  let dd  = ndh * ndh * (a2 - 1.0) + 1.0;
  let D   = a2 / (3.14159265 * dd * dd);
  let k   = a * 0.5;
  let G   = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  let F   = fresnelSchlick(max(dot(h, v), 0.0), 0.04);
  return D * G * F / (4.0 * ndv * ndl);
}

// ─── One sample ────────────────────────────────────────────

fn shade(px: vec2f) -> vec3f {
  let accumulating = u.frame > 0.5;
  let pixelAngle   = 2.0 * u.fovScale / u.resolution.y;

  // Sub-pixel jitter (none on the first frame so a moving camera stays stable).
  let jitter = select(vec2f(0.5), rand2(), accumulating);
  let ndc    = ((px - 0.5 + jitter) / u.resolution) * 2.0 - 1.0;
  let aspect = u.resolution.x / u.resolution.y;
  var rd = normalize(u.camFwd
                   + u.camRight * ndc.x * aspect * u.fovScale
                   - u.camUp    * ndc.y * u.fovScale);
  var ro = u.camPos;

  // Thin lens.
  if (u.aperture > 0.0 && accumulating) {
    let focal = ro + rd * (u.focusDist / dot(rd, u.camFwd));
    let lens  = concentric(rand2()) * u.aperture;
    ro = ro + u.camRight * lens.x + u.camUp * lens.y;
    rd = normalize(focal - ro);
  }

  let h    = march(ro, rd, pixelAngle);
  let glow = vec3f(0.35, 0.45, 0.85) * u.glow * pow(h.steps / u.marchSteps, 2.0);

  if (!h.hit) { return background(rd) + glow; }

  let p   = ro + rd * h.t;
  let eps = max(h.t * pixelAngle * u.detail, 1e-6);
  let n   = calcNormal(p, eps);
  let v   = -rd;
  let po  = p + n * eps * 2.0;

  let albedo = palette(log(deTrap(p) + 1e-4) * u.colorScale + u.paletteOffset);

  // Key light: an area light, sampled once per frame -> soft shadows converge.
  let l       = coneSample(normalize(u.lightDir), select(0.0, u.lightSize, accumulating));
  let ndl     = max(dot(n, l), 0.0);
  var vis     = 0.0;
  if (ndl > 0.0) { vis = select(1.0, 0.0, occluded(po, l, eps, 2.0 * u.boundR)); }
  let sun     = vec3f(1.0, 0.92, 0.80) * u.lightPower;

  // Sky light: one cosine-weighted occlusion ray per frame (ray-traced AO).
  var ambientVis: f32;
  var skyDir = n;
  if (accumulating) {
    skyDir     = cosineHemisphere(n);
    ambientVis = select(1.0, 0.0, occluded(po, skyDir, eps, 0.6 * u.boundR));
  } else {
    ambientVis = fastAO(p, n, eps);
  }
  ambientVis = mix(1.0, ambientVis, u.aoStrength);

  var col = albedo * sun * ndl * vis
          + albedo * skyColor(skyDir) * u.ambient * ambientVis
          + sun * ggxSpec(n, v, l, u.roughness) * ndl * vis * u.specular;

  // Camera light: a lamp riding on the camera, so crevices you fly into aren't black.
  // Its reach scales with how close the camera is to the surface, so it behaves the
  // same at every zoom level. Unshadowed: from the eye, its shadows are hidden anyway.
  if (u.camLight > 0.0) {
    let toCam = u.camPos - p;
    let dc    = length(toCam);
    let lc    = toCam / dc;
    let reach = max(u.camDist, 1e-6) * 6.0;
    let fall  = 1.0 / (1.0 + (dc / reach) * (dc / reach));
    let lamp  = vec3f(1.0, 0.96, 0.9) * u.camLight * fall;
    let ndc   = max(dot(n, lc), 0.0);
    col += lamp * (albedo * ndc + ggxSpec(n, v, lc, u.roughness) * ndc * u.specular);
  }

  // Atmosphere: distance fog toward the background, then the step-count glow.
  col  = mix(background(rd), col, exp(-h.t * u.fog));
  col += glow;
  return col;
}

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let px = frag.xy;
  rngState = pcg(u32(px.x) + pcg(u32(px.y) + pcg(u32(u.frame))));
  let sample = shade(px);
  if (u.frame < 0.5) { return vec4f(sample, 1.0); }
  let prev = textureLoad(prevAccum, vec2i(px), 0).rgb;
  return vec4f(prev + (sample - prev) / (u.frame + 1.0), 1.0);
}
