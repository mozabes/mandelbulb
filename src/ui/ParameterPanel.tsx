import { Slider } from './Slider.js';
import { Section } from './Section.js';
import type { MandelbulbParams } from '../params.js';
import { DEFAULT_PARAMS, PALETTES, PRESETS } from '../params.js';

interface Props {
  params:   MandelbulbParams;
  onChange: (p: MandelbulbParams) => void;
}

type NumKey = { [K in keyof MandelbulbParams]: MandelbulbParams[K] extends number ? K : never }[keyof MandelbulbParams];

export function ParameterPanel({ params, onChange }: Props) {
  const set = <K extends keyof MandelbulbParams>(key: K) => (v: MandelbulbParams[K]) =>
    onChange({ ...params, [key]: v });

  // Compact slider factory: S('power', 'Power', 2, 16, 0.1, 1)
  const S = (key: NumKey, label: string, min: number, max: number, step: number, decimals = 2) => (
    <Slider key={key} label={label} min={min} max={max} step={step} decimals={decimals}
            value={params[key]} onChange={set(key)} />
  );

  const isBox = params.formula === 'mandelbox';

  return (
    <div style={panelStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ color: '#e0d8ff', fontSize: 13, fontWeight: 'bold' }}>mandelbulb</span>
        <select style={selectStyle} value=""
                onChange={e => e.target.value && onChange({ ...DEFAULT_PARAMS, ...PRESETS[e.target.value] })}>
          <option value="">Preset…</option>
          {Object.keys(PRESETS).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      <Section title="Fractal">
        <Row label="Formula">
          <select style={selectStyle} value={params.formula}
                  onChange={e => set('formula')(e.target.value as MandelbulbParams['formula'])}>
            <option value="mandelbulb">Mandelbulb</option>
            <option value="mandelbox">Mandelbox</option>
          </select>
        </Row>
        {isBox ? <>
          {S('boxScale', 'Scale', -3, 3, 0.01)}
          {S('boxMinR', 'Min radius', 0.05, 1, 0.01)}
          {S('boxFixedR', 'Fixed radius', 0.5, 2, 0.01)}
          {S('boxFold', 'Fold limit', 0.5, 2, 0.01)}
        </> : <>
          {S('power', 'Power', 2, 16, 0.1, 1)}
          {S('bailout', 'Bailout', 1.5, 8, 0.1, 1)}
        </>}
        {S('maxIter', 'Iterations', 4, 40, 1, 0)}
        <Row label="Julia">
          <input type="checkbox" checked={params.julia} onChange={e => set('julia')(e.target.checked)} />
        </Row>
        {params.julia && <>
          {S('juliaX', 'Julia X', -1.5, 1.5, 0.005, 3)}
          {S('juliaY', 'Julia Y', -1.5, 1.5, 0.005, 3)}
          {S('juliaZ', 'Julia Z', -1.5, 1.5, 0.005, 3)}
        </>}
      </Section>

      <Section title="Camera">
        {S('fov', 'Field of view', 10, 100, 1, 0)}
        {S('aperture', 'Aperture (DOF)', 0, 0.1, 0.001, 3)}
        {S('focusDist', 'Focus (0 = auto)', 0, 6, 0.01)}
      </Section>

      <Section title="Light">
        {S('lightAzimuth', 'Azimuth', -180, 180, 1, 0)}
        {S('lightElevation', 'Elevation', -10, 90, 1, 0)}
        {S('lightSize', 'Size (softness)', 0, 20, 0.1, 1)}
        {S('lightPower', 'Key power', 0, 6, 0.05)}
        {S('ambient', 'Sky light', 0, 3, 0.05)}
        {S('aoStrength', 'Occlusion', 0, 1, 0.01)}
        {S('camLight', 'Camera light', 0, 4, 0.05)}
      </Section>

      <Section title="Material & colour">
        <Row label="Palette">
          <select style={selectStyle} value={params.palette} onChange={e => set('palette')(Number(e.target.value))}>
            {PALETTES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        </Row>
        {S('paletteOffset', 'Palette offset', 0, 1, 0.005, 3)}
        {S('colorScale', 'Colour scale', 0, 5, 0.05)}
        {S('specular', 'Specular', 0, 3, 0.05)}
        {S('roughness', 'Roughness', 0.02, 1, 0.01)}
      </Section>

      <Section title="Atmosphere" defaultOpen={false}>
        {S('fog', 'Fog', 0, 0.5, 0.005, 3)}
        {S('glow', 'Glow', 0, 2, 0.01)}
        {S('exposure', 'Exposure', 0.2, 4, 0.05)}
      </Section>

      <Section title="Quality" defaultOpen={false}>
        {S('detail', 'Detail (px)', 0.25, 4, 0.05)}
        {S('marchSteps', 'March steps', 64, 1000, 8, 0)}
        {S('stepFactor', 'Step factor', 0.3, 1, 0.01)}
        {S('maxSamples', 'Max samples', 1, 4096, 1, 0)}
      </Section>

      <div style={{ marginTop: 12, fontSize: 10, color: '#6c6490', lineHeight: 1.6 }}>
        Drag — orbit · wheel — zoom<br />
        F — fly (WASD, Q/E, wheel = speed)<br />
        P — panel · X — export video<br />
        Hold still and it refines.
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <span style={{ color: '#a09ac8', fontSize: 11, letterSpacing: '0.04em' }}>{label}</span>
      {children}
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.07)', color: '#d0c8f0',
  border: '1px solid rgba(160,120,255,0.25)', borderRadius: 4,
  padding: '2px 6px', font: '11px monospace',
};

const panelStyle: React.CSSProperties = {
  position:       'fixed',
  top:            0,
  left:           0,
  bottom:         0,
  width:          250,
  background:     'rgba(5,3,15,0.88)',
  borderRight:    '1px solid rgba(160,120,255,0.15)',
  padding:        '16px 14px',
  overflowY:      'auto',
  fontFamily:     'monospace',
  backdropFilter: 'blur(12px)',
  zIndex:         100,
};
