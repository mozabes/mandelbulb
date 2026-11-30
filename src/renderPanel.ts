import type { MandelbulbRenderer, View } from './renderer.js';
import type { MandelbulbParams } from './params.js';
import { exportVideo, RENDER_PRESETS } from './exportVideo.js';
import { paramsRef } from './ui/index.js';

type ResolveView = (pos: readonly [number, number, number], target: readonly [number, number, number], p: MandelbulbParams) => View;

export function createRenderPanel(renderer: MandelbulbRenderer, resolveView: ResolveView) {
  let visible = false;
  let rendering = false;

  const panel = document.createElement('div');
  panel.style.cssText = `
    position: fixed; top: 20px; right: 20px; z-index: 1000;
    background: rgba(5,3,15,0.92); color: #c0b8e8;
    border: 1px solid rgba(160,120,255,0.3);
    border-radius: 8px; padding: 20px; width: 280px;
    font: 13px/1.6 monospace; display: none;
    backdrop-filter: blur(8px);
  `;

  panel.innerHTML = `
    <div style="font-size:15px;font-weight:bold;margin-bottom:14px;color:#e0d8ff">
      Export Video
    </div>

    <label>Resolution</label><br>
    <select id="res" style="${inputStyle}">
      <option value="720p">1280×720 (720p)</option>
      <option value="1080p" selected>1920×1080 (1080p)</option>
      <option value="4K">3840×2160 (4K)</option>
    </select><br><br>

    <label>Duration (seconds)</label><br>
    <input id="dur" type="number" min="1" max="120" value="10" style="${inputStyle}"><br><br>

    <label>FPS</label><br>
    <select id="fps" style="${inputStyle}">
      <option value="24">24</option>
      <option value="30" selected>30</option>
      <option value="60">60</option>
    </select><br><br>

    <label>Samples per frame</label><br>
    <input id="spp" type="number" min="1" max="4096" value="128" style="${inputStyle}"><br><br>

    <label>Orbit turns</label><br>
    <input id="turns" type="number" min="0" max="10" step="0.5" value="1" style="${inputStyle}"><br><br>

    <div id="progress-wrap" style="display:none;margin-bottom:12px">
      <div style="font-size:11px;margin-bottom:4px;color:#a09ac0" id="progress-label">Rendering…</div>
      <div style="background:rgba(255,255,255,0.1);border-radius:4px;height:6px;overflow:hidden">
        <div id="progress-bar" style="background:#9060ff;height:100%;width:0%;transition:width 0.1s"></div>
      </div>
    </div>

    <div style="display:flex;gap:8px">
      <button id="render-btn" style="${btnStyle('#7040e0')}">Render & Export</button>
      <button id="close-btn"  style="${btnStyle('rgba(255,255,255,0.08)')}">Close</button>
    </div>

    <div style="margin-top:12px;font-size:11px;color:#6860a0">
      Exports as .webm — convert to .mp4 with:<br>
      <code style="color:#a090d0">ffmpeg -i file.webm output.mp4</code>
    </div>
  `;

  document.body.appendChild(panel);

  const progressWrap  = panel.querySelector('#progress-wrap')  as HTMLElement;
  const progressBar   = panel.querySelector('#progress-bar')   as HTMLElement;
  const progressLabel = panel.querySelector('#progress-label') as HTMLElement;
  const renderBtn     = panel.querySelector('#render-btn')     as HTMLButtonElement;
  const closeBtn      = panel.querySelector('#close-btn')      as HTMLButtonElement;

  renderBtn.onclick = async () => {
    if (rendering) return;
    rendering = true;
    renderBtn.disabled = true;
    renderBtn.textContent = 'Rendering…';
    progressWrap.style.display = 'block';

    const res     = (panel.querySelector('#res')   as HTMLSelectElement).value as keyof typeof RENDER_PRESETS;
    const dur     = Number((panel.querySelector('#dur')   as HTMLInputElement).value);
    const fps     = Number((panel.querySelector('#fps')   as HTMLSelectElement).value);
    const turns   = Number((panel.querySelector('#turns') as HTMLInputElement).value);
    const spp     = Number((panel.querySelector('#spp')   as HTMLInputElement).value);
    const { width, height } = RENDER_PRESETS[res];

    try {
      await exportVideo(renderer, {
        width, height, fps, duration: dur,
        params:      { ...paramsRef.current },
        samples:     spp,
        resolveView,
        orbitRadius: 2.5,
        orbitHeight: 0.3,
        orbitTurns:  turns,
        onProgress(ratio, frame, total) {
          progressBar.style.width   = `${ratio * 100}%`;
          progressLabel.textContent = `Frame ${frame + 1} / ${total}`;
        },
      });
    } finally {
      rendering = false;
      renderBtn.disabled  = false;
      renderBtn.textContent = 'Render & Export';
      progressWrap.style.display = 'none';
      progressBar.style.width    = '0%';
    }
  };

  closeBtn.onclick = () => toggle(false);

  function toggle(state?: boolean) {
    visible = state ?? !visible;
    panel.style.display = visible ? 'block' : 'none';
  }

  return { toggle };
}

const inputStyle = `
  width:100%; background:rgba(255,255,255,0.07);
  color:#d0c8f0; border:1px solid rgba(160,120,255,0.25);
  border-radius:4px; padding:5px 8px; font:12px monospace;
  box-sizing:border-box;
`.replace(/\s+/g, ' ');

function btnStyle(bg: string) {
  return `
    flex:1; padding:8px; border:none; border-radius:5px;
    background:${bg}; color:#e0d8ff;
    cursor:pointer; font:13px monospace;
  `.replace(/\s+/g, ' ');
}
