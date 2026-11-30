import type { GPU } from 'ygg-engine';
import type { MandelbulbParams } from './params.js';
import { boundRadius } from './params.js';
import { cameraBasis } from './camera.js';
import traceSource   from './shaders/mandelbulb.wgsl?raw';
import presentSource from './shaders/present.wgsl?raw';

type V3 = readonly [number, number, number];

export interface View {
  pos:       V3;
  target:    V3;
  focusDist: number;   // resolved (autofocus already applied)
  camDist:   number;   // distance estimate at the camera (scales the camera light)
}

export interface RenderOptions {
  /** Camera/params are changing: draw a single cheap sample at `scale` resolution. */
  moving: boolean;
  /** Render-resolution factor used while moving (from dynamic resolution). */
  scale:  number;
}

// Must match `Uniforms` in mandelbulb.wgsl: 13 rows of 16 bytes.
const TRACE_FLOATS = 52;
const ACCUM_FORMAT: GPUTextureFormat = 'rgba32float';

/**
 * One accumulation surface: two ping-pong HDR textures plus its own uniforms,
 * so the live view and an offline capture never trample each other.
 */
interface Target {
  width: number; height: number;
  frame: number;
  textures:   [GPUTexture, GPUTexture];
  traceUbo:   GPUBuffer;
  presentUbo: GPUBuffer;
  traceBind:   [GPUBindGroup, GPUBindGroup];   // [i] reads textures[i], writes textures[1-i]
  presentBind: [GPUBindGroup, GPUBindGroup];   // [i] reads textures[i]
  current: 0 | 1;                              // texture holding the latest average
  destroy(): void;
}

export interface MandelbulbRenderer {
  /**
   * Draw one frame. While moving it renders one sample at reduced resolution; once
   * still it accumulates at full resolution. Returns samples accumulated (0 while moving).
   */
  render(view: View, params: MandelbulbParams, opts: RenderOptions): number;
  /** Offline: accumulate `samples` frames at w×h and return RGBA8 pixels. */
  captureFrame(width: number, height: number, view: View, params: MandelbulbParams,
               samples: number): Promise<Uint8Array>;
  destroy(): void;
}

export function createMandelbulbRenderer(gpu: GPU): MandelbulbRenderer {
  const { device, context, format, canvas } = gpu;

  const traceModule   = device.createShaderModule({ code: traceSource });
  const presentModule = device.createShaderModule({ code: presentSource });

  const bindLayout = (visibility: number) => device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: { type: 'uniform' } },
      { binding: 1, visibility, texture: { sampleType: 'unfilterable-float' } },
    ],
  });
  const traceLayout   = bindLayout(GPUShaderStage.FRAGMENT);
  const presentLayout = bindLayout(GPUShaderStage.FRAGMENT);

  const tracePipeline = device.createRenderPipeline({
    layout:   device.createPipelineLayout({ bindGroupLayouts: [traceLayout] }),
    vertex:   { module: traceModule, entryPoint: 'vs' },
    fragment: { module: traceModule, entryPoint: 'fs', targets: [{ format: ACCUM_FORMAT }] },
  });
  const presentPipeline = (fmt: GPUTextureFormat) => device.createRenderPipeline({
    layout:   device.createPipelineLayout({ bindGroupLayouts: [presentLayout] }),
    vertex:   { module: presentModule, entryPoint: 'vs' },
    fragment: { module: presentModule, entryPoint: 'fs', targets: [{ format: fmt }] },
  });
  const screenPresent  = presentPipeline(format);
  const capturePresent = presentPipeline('rgba8unorm');

  function createTarget(width: number, height: number): Target {
    const tex = () => device.createTexture({
      size: { width, height }, format: ACCUM_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const textures: [GPUTexture, GPUTexture] = [tex(), tex()];
    const traceUbo   = device.createBuffer({ size: TRACE_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const presentUbo = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const group = (layout: GPUBindGroupLayout, ubo: GPUBuffer, t: GPUTexture) => device.createBindGroup({
      layout, entries: [{ binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: t.createView() }],
    });
    return {
      width, height, frame: 0, current: 0, textures, traceUbo, presentUbo,
      traceBind:   [group(traceLayout, traceUbo, textures[0]),     group(traceLayout, traceUbo, textures[1])],
      presentBind: [group(presentLayout, presentUbo, textures[0]), group(presentLayout, presentUbo, textures[1])],
      destroy() { textures.forEach(t => t.destroy()); traceUbo.destroy(); presentUbo.destroy(); },
    };
  }

  const traceData = new Float32Array(TRACE_FLOATS);

  function writeUniforms(t: Target, view: View, p: MandelbulbParams) {
    const [px, py, pz] = view.pos;
    const { fwd: [fx, fy, fz], right: [rx, , rz], up: [ux, uy, uz] } = cameraBasis(view.pos, view.target);

    const az = p.lightAzimuth * Math.PI / 180, el = p.lightElevation * Math.PI / 180;
    const deg = Math.PI / 180;

    traceData.set([
      t.width, t.height, t.frame, 0,
      px, py, pz, Math.tan(p.fov * deg / 2),
      rx, 0, rz, p.aperture,
      ux, uy, uz, view.focusDist,
      fx, fy, fz, p.detail,
      Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az), p.lightSize * deg,
      p.juliaX, p.juliaY, p.juliaZ, p.julia ? 1 : 0,
      p.formula === 'mandelbox' ? 1 : 0, p.power, p.maxIter, p.bailout,
      p.boxScale, p.boxMinR ** 2, p.boxFixedR ** 2, p.boxFold,
      p.marchSteps, boundRadius(p), p.palette, p.paletteOffset,
      p.colorScale, p.lightPower, p.ambient, p.aoStrength,
      p.specular, p.roughness, p.fog, p.glow,
      p.stepFactor, p.camLight, view.camDist, 0,
    ]);
    device.queue.writeBuffer(t.traceUbo, 0, traceData);
  }

  function writePresent(t: Target, p: MandelbulbParams, screenW: number, screenH: number) {
    device.queue.writeBuffer(t.presentUbo, 0, new Float32Array([p.exposure, screenW, screenH, 0]));
  }

  function encodeTrace(encoder: GPUCommandEncoder, t: Target) {
    const src = t.current, dst = (1 - src) as 0 | 1;
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: t.textures[dst].createView(), loadOp: 'clear', storeOp: 'store',
                           clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(tracePipeline);
    pass.setBindGroup(0, t.traceBind[src]);
    pass.draw(3);
    pass.end();
    t.current = dst;
    t.frame++;
  }

  function encodePresent(encoder: GPUCommandEncoder, t: Target, pipeline: GPURenderPipeline, view: GPUTextureView) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, t.presentBind[t.current]);
    pass.draw(3);
    pass.end();
  }

  // Full-resolution surface for accumulating, and a reduced one for motion.
  let full:    Target | null = null;
  let preview: Target | null = null;
  const fit = (t: Target | null, w: number, h: number) => {
    if (t && t.width === w && t.height === h) return t;
    t?.destroy();
    return createTarget(w, h);
  };

  return {
    render(view, params, { moving, scale }) {
      const W = canvas.width, H = canvas.height;
      let t: Target;
      if (moving) {
        preview = fit(preview, Math.max(1, Math.round(W * scale)), Math.max(1, Math.round(H * scale)));
        t = preview;
        t.frame = 0;                         // single, un-jittered sample each frame
        if (full) full.frame = 0;            // accumulation restarts once we stop
      } else {
        full = fit(full, W, H);
        t = full;
      }

      const encoder = device.createCommandEncoder();
      if (t.frame < params.maxSamples) {     // once converged, stop tracing but keep presenting
        writeUniforms(t, view, params);
        encodeTrace(encoder, t);
      }
      writePresent(t, params, W, H);
      encodePresent(encoder, t, screenPresent, context.getCurrentTexture().createView());
      device.queue.submit([encoder.finish()]);
      return moving ? 0 : t.frame;
    },

    async captureFrame(width, height, view, params, samples) {
      const t = createTarget(width, height);
      for (let i = 0; i < samples; i++) {
        writeUniforms(t, view, params);   // frame index changes every sample
        const enc = device.createCommandEncoder();
        encodeTrace(enc, t);
        device.queue.submit([enc.finish()]);
        // Don't let a huge capture queue thousands of passes at once.
        if (i % 8 === 7) await device.queue.onSubmittedWorkDone();
      }

      const out = device.createTexture({
        size: { width, height }, format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const bytesPerRow = Math.ceil(width * 4 / 256) * 256;
      const readBuffer  = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });

      writePresent(t, params, width, height);
      const enc = device.createCommandEncoder();
      encodePresent(enc, t, capturePresent, out.createView());
      enc.copyTextureToBuffer({ texture: out }, { buffer: readBuffer, bytesPerRow, rowsPerImage: height }, { width, height });
      device.queue.submit([enc.finish()]);

      await readBuffer.mapAsync(GPUMapMode.READ);
      const src = new Uint8Array(readBuffer.getMappedRange());
      const pixels = new Uint8Array(width * height * 4);
      for (let row = 0; row < height; row++) {
        pixels.set(src.subarray(row * bytesPerRow, row * bytesPerRow + width * 4), row * width * 4);
      }
      readBuffer.unmap();
      readBuffer.destroy();
      out.destroy();
      t.destroy();
      return pixels;
    },

    destroy() { full?.destroy(); preview?.destroy(); },
  };
}
