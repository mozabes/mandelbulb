import type { GPU } from 'ygg-engine';
import type { MandelbulbParams } from './params.js';
import shaderSource from './shaders/mandelbulb.wgsl?raw';

// 128 bytes / 32 floats — must match the Uniforms struct in mandelbulb.wgsl.
const UNIFORM_FLOATS = 32;

export interface MandelbulbRenderer {
  render(
    elapsed:   number,
    camPos:    readonly [number, number, number],
    camTarget: readonly [number, number, number],
    params:    MandelbulbParams,
  ): void;
  // Returns raw RGBA bytes at the given resolution for offline export.
  captureFrame(
    width:     number,
    height:    number,
    elapsed:   number,
    camPos:    readonly [number, number, number],
    camTarget: readonly [number, number, number],
    params:    MandelbulbParams,
  ): Promise<Uint8Array>;
  destroy(): void;
}

export function createMandelbulbRenderer(gpu: GPU): MandelbulbRenderer {
  const { device, context, format, canvas } = gpu;

  const shaderModule = device.createShaderModule({ code: shaderSource });

  const uniformBuffer = device.createBuffer({
    size:  UNIFORM_FLOATS * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const uniformData = new Float32Array(UNIFORM_FLOATS);

  const bindGroupLayout = device.createBindGroupLayout({
    entries: [{
      binding:    0,
      visibility: GPUShaderStage.FRAGMENT,
      buffer:     { type: 'uniform' },
    }],
  });

  const bindGroup = device.createBindGroup({
    layout:  bindGroupLayout,
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });

  const pipeline = device.createRenderPipeline({
    layout:    device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
    vertex:    { module: shaderModule, entryPoint: 'vs' },
    fragment:  { module: shaderModule, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });

  // Separate pipeline targeting rgba8unorm for pixel readback.
  const capturePipeline = device.createRenderPipeline({
    layout:    device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
    vertex:    { module: shaderModule, entryPoint: 'vs' },
    fragment:  { module: shaderModule, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list' },
  });

  let querySet:    GPUQuerySet | null = null;
  let queryBuffer: GPUBuffer  | null = null;
  if (device.features.has('timestamp-query')) {
    querySet    = device.createQuerySet({ type: 'timestamp', count: 2 });
    queryBuffer = device.createBuffer({
      size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
  }

  function writeUniforms(
    w: number, h: number, elapsed: number,
    camPos: readonly [number, number, number],
    camTarget: readonly [number, number, number],
    params: MandelbulbParams,
  ) {
    uniformData[0]  = w;
    uniformData[1]  = h;
    uniformData[2]  = elapsed;
    uniformData[3]  = 0;
    uniformData[4]  = camPos[0];
    uniformData[5]  = camPos[1];
    uniformData[6]  = camPos[2];
    uniformData[7]  = 0;
    uniformData[8]  = camTarget[0];
    uniformData[9]  = camTarget[1];
    uniformData[10] = camTarget[2];
    uniformData[11] = 0;
    uniformData[12] = params.power;
    uniformData[13] = params.maxIter;
    uniformData[14] = params.bailout;
    uniformData[15] = 0;
    uniformData[16] = params.paletteOffset;
    uniformData[17] = params.colorScale;
    uniformData[18] = params.marchSteps;
    uniformData[19] = params.aoSamples;
    uniformData[20] = params.aoRadius;
    uniformData[21] = params.shadowSoftness;
    uniformData[22] = params.ambientStrength;
    uniformData[23] = 0;
    uniformData[24] = params.lightDirX;
    uniformData[25] = params.lightDirY;
    uniformData[26] = params.lightDirZ;
    uniformData[27] = 0;
    uniformData[28] = params.roughness;
    uniformData[29] = params.fillStrength;
    uniformData[30] = 0;
    uniformData[31] = 0;
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);
  }

  return {
    render(elapsed, camPos, camTarget, params) {
      writeUniforms(canvas.width, canvas.height, elapsed, camPos, camTarget, params);

      const encoder  = device.createCommandEncoder();
      const passDesc: GPURenderPassDescriptor = {
        colorAttachments: [{
          view:       context.getCurrentTexture().createView(),
          clearValue: { r: 0.02, g: 0.012, b: 0.059, a: 1.0 },
          loadOp:     'clear',
          storeOp:    'store',
        }],
      };
      if (querySet) {
        passDesc.timestampWrites = {
          querySet,
          beginningOfPassWriteIndex: 0,
          endOfPassWriteIndex:       1,
        };
      }
      const pass = encoder.beginRenderPass(passDesc);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      if (querySet && queryBuffer) encoder.resolveQuerySet(querySet, 0, 2, queryBuffer, 0);
      device.queue.submit([encoder.finish()]);
    },

    async captureFrame(width, height, elapsed, camPos, camTarget, params) {
      writeUniforms(width, height, elapsed, camPos, camTarget, params);

      // Render to an rgba8unorm texture we can copy from.
      const renderTex = device.createTexture({
        size:   { width, height },
        format: 'rgba8unorm',
        usage:  GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });

      // bytesPerRow must be a multiple of 256.
      const bytesPerRow = Math.ceil(width * 4 / 256) * 256;
      const readBuffer  = device.createBuffer({
        size:  bytesPerRow * height,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });

      const encoder = device.createCommandEncoder();
      const pass    = encoder.beginRenderPass({
        colorAttachments: [{
          view:       renderTex.createView(),
          clearValue: { r: 0.02, g: 0.012, b: 0.059, a: 1.0 },
          loadOp:     'clear',
          storeOp:    'store',
        }],
      });
      pass.setPipeline(capturePipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();

      encoder.copyTextureToBuffer(
        { texture: renderTex },
        { buffer: readBuffer, bytesPerRow, rowsPerImage: height },
        { width, height },
      );
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();

      await readBuffer.mapAsync(GPUMapMode.READ);
      // Copy before unmapping; strip padding if bytesPerRow > width * 4.
      const src    = new Uint8Array(readBuffer.getMappedRange());
      const pixels = new Uint8Array(width * height * 4);
      const stride = width * 4;
      for (let row = 0; row < height; row++) {
        pixels.set(src.subarray(row * bytesPerRow, row * bytesPerRow + stride), row * stride);
      }
      readBuffer.unmap();
      readBuffer.destroy();
      renderTex.destroy();
      return pixels;
    },

    destroy() {
      uniformBuffer.destroy();
      queryBuffer?.destroy();
      querySet?.destroy();
    },
  };
}
