import { Slider } from './Slider.js';
import { Section } from './Section.js';
import type { MandelbulbParams } from '../params.js';
import { PREVIEW_PARAMS, RENDER_PARAMS } from '../params.js';

interface Props {
  params:   MandelbulbParams;
  quality:  'preview' | 'render';
  onChange: (p: MandelbulbParams) => void;
  onQualityChange: (q: 'preview' | 'render') => void;
}

export function ParameterPanel({ params, quality, onChange, onQualityChange }: Props) {
  const set = (key: keyof MandelbulbParams) => (v: number) =>
    onChange({ ...params, [key]: v });

  const toggleQuality = () => {
    const next = quality === 'preview' ? 'render' : 'preview';
    const base = next === 'preview' ? PREVIEW_PARAMS : RENDER_PARAMS;
    onQualityChange(next);
    onChange({ ...base, ...pick(params, 'power', 'maxIter', 'bailout', 'paletteOffset', 'colorScale',
      'lightDirX', 'lightDirY', 'lightDirZ', 'ambientStrength', 'roughness', 'fillStrength') });
  };

  return (
    <div style={panelStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <span style={{ color: '#e0d8ff', fontSize: 13, fontWeight: 'bold' }}>Parameters</span>
        <button onClick={toggleQuality} style={qualityBtnStyle(quality === 'render')}>
          {quality === 'render' ? 'Render' : 'Preview'}
        </button>
      </div>

      <Section title="Fractal">
        <Slider label="Power"      min={2}   max={16}  step={0.1} decimals={1} value={params.power}   onChange={set('power')} />
        <Slider label="Iterations" min={8}   max={256} step={1}   decimals={0} value={params.maxIter} onChange={set('maxIter')} />
        <Slider label="Bailout"    min={1}   max={8}   step={0.1} decimals={1} value={params.bailout} onChange={set('bailout')} />
      </Section>

      <Section title="Color">
        <Slider label="Palette Offset" min={0}   max={1} step={0.01} value={params.paletteOffset} onChange={set('paletteOffset')} />
        <Slider label="Color Scale"    min={0.1} max={5} step={0.05} decimals={2} value={params.colorScale}    onChange={set('colorScale')} />
      </Section>

      <Section title="Lighting">
        <Slider label="Light X"   min={-1} max={1} step={0.01} value={params.lightDirX}       onChange={set('lightDirX')} />
        <Slider label="Light Y"   min={-1} max={1} step={0.01} value={params.lightDirY}       onChange={set('lightDirY')} />
        <Slider label="Light Z"   min={-1} max={1} step={0.01} value={params.lightDirZ}       onChange={set('lightDirZ')} />
        <Slider label="Ambient"   min={0}  max={1} step={0.01} value={params.ambientStrength} onChange={set('ambientStrength')} />
        <Slider label="Fill"      min={0}  max={1} step={0.01} value={params.fillStrength}    onChange={set('fillStrength')} />
        <Slider label="Roughness" min={0}  max={1} step={0.01} value={params.roughness}       onChange={set('roughness')} />
      </Section>

      <Section title="Quality" defaultOpen={false}>
        <Slider label="March Steps"    min={64}  max={512} step={8}   decimals={0} value={params.marchSteps}    onChange={set('marchSteps')} />
        <Slider label="AO Samples"     min={0}   max={64}  step={1}   decimals={0} value={params.aoSamples}     onChange={set('aoSamples')} />
        <Slider label="AO Radius"      min={0.1} max={2}   step={0.05}             value={params.aoRadius}      onChange={set('aoRadius')} />
        <Slider label="Shadow Softness" min={1}  max={32}  step={0.5} decimals={1} value={params.shadowSoftness} onChange={set('shadowSoftness')} />
      </Section>

      <div style={{ marginTop: 12, fontSize: 10, color: '#504870', lineHeight: 1.6 }}>
        P — toggle panel<br />
        F — orbit / flight<br />
        E — export video
      </div>
    </div>
  );
}

const panelStyle: React.CSSProperties = {
  position:       'fixed',
  top:            0,
  left:           0,
  bottom:         0,
  width:          240,
  background:     'rgba(5,3,15,0.88)',
  borderRight:    '1px solid rgba(160,120,255,0.15)',
  padding:        '16px 14px',
  overflowY:      'auto',
  fontFamily:     'monospace',
  backdropFilter: 'blur(12px)',
  zIndex:         100,
};

function qualityBtnStyle(isRender: boolean): React.CSSProperties {
  return {
    padding:      '3px 10px',
    border:       `1px solid ${isRender ? '#7040e0' : 'rgba(160,120,255,0.3)'}`,
    borderRadius: 4,
    background:   isRender ? 'rgba(112,64,224,0.3)' : 'none',
    color:        isRender ? '#c0a0ff' : '#706890',
    fontSize:     10,
    fontFamily:   'monospace',
    cursor:       'pointer',
    letterSpacing: '0.06em',
  };
}

function pick<T extends object, K extends keyof T>(obj: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map(k => [k, obj[k]])) as Pick<T, K>;
}
