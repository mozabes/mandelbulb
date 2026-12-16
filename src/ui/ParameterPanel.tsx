import { Accordion, Heading, Kbd, Range, Select, Stack, Switch, Text } from '@mozabes/ygg-ui';
import type { MandelbulbParams } from '../params.js';
import { DEFAULT_PARAMS, PALETTES, PRESETS } from '../params.js';
import styles from './ui.module.css';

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
    <Range key={key} label={label} min={min} max={max} step={step} showValue format={v => v.toFixed(decimals)}
           value={params[key]} onChange={e => set(key)(Number(e.target.value))} />
  );

  const isBox = params.formula === 'mandelbox';

  const sections = [
    { value: 'fractal', label: 'Fractal', content: <>
      <Select label="Formula" value={params.formula}
              onChange={e => set('formula')(e.target.value as MandelbulbParams['formula'])}>
        <option value="mandelbulb">Mandelbulb</option>
        <option value="mandelbox">Mandelbox</option>
      </Select>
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
      <Switch label="Julia" checked={params.julia} onChange={e => set('julia')(e.target.checked)} />
      {params.julia && <>
        {S('juliaX', 'Julia X', -1.5, 1.5, 0.005, 3)}
        {S('juliaY', 'Julia Y', -1.5, 1.5, 0.005, 3)}
        {S('juliaZ', 'Julia Z', -1.5, 1.5, 0.005, 3)}
      </>}
    </> },
    { value: 'camera', label: 'Camera', content: <>
      {S('fov', 'Field of view', 10, 100, 1, 0)}
      {S('aperture', 'Aperture (DOF)', 0, 0.1, 0.001, 3)}
      {S('focusDist', 'Focus (0 = auto)', 0, 6, 0.01)}
    </> },
    { value: 'light', label: 'Light', content: <>
      {S('lightAzimuth', 'Azimuth', -180, 180, 1, 0)}
      {S('lightElevation', 'Elevation', -10, 90, 1, 0)}
      {S('lightSize', 'Size (softness)', 0, 20, 0.1, 1)}
      {S('lightPower', 'Key power', 0, 6, 0.05)}
      {S('ambient', 'Sky light', 0, 3, 0.05)}
      {S('aoStrength', 'Occlusion', 0, 1, 0.01)}
      {S('camLight', 'Camera light', 0, 4, 0.05)}
    </> },
    { value: 'material', label: 'Material & colour', content: <>
      <Select label="Palette" value={params.palette} onChange={e => set('palette')(Number(e.target.value))}>
        {PALETTES.map((n, i) => <option key={n} value={i}>{n}</option>)}
      </Select>
      {S('paletteOffset', 'Palette offset', 0, 1, 0.005, 3)}
      {S('colorScale', 'Colour scale', 0, 5, 0.05)}
      {S('specular', 'Specular', 0, 3, 0.05)}
      {S('roughness', 'Roughness', 0.02, 1, 0.01)}
    </> },
    { value: 'atmosphere', label: 'Atmosphere', content: <>
      {S('fog', 'Fog', 0, 0.5, 0.005, 3)}
      {S('glow', 'Glow', 0, 2, 0.01)}
      {S('exposure', 'Exposure', 0.2, 4, 0.05)}
    </> },
    { value: 'quality', label: 'Quality', content: <>
      {S('detail', 'Detail (px)', 0.25, 4, 0.05)}
      {S('marchSteps', 'March steps', 64, 1000, 8, 0)}
      {S('stepFactor', 'Step factor', 0.3, 1, 0.01)}
      {S('maxSamples', 'Max samples', 1, 4096, 1, 0)}
    </> },
  ].map(s => ({ ...s, content: <Stack gap="medium">{s.content}</Stack> }));

  return (
    <aside className={styles.panel} aria-label="Settings">
      <Stack gap="large" padding="medium">
        <Heading level={1} size="medium">mandelbulb</Heading>
        <Select label="Preset" value=""
                onChange={e => e.target.value && onChange({ ...DEFAULT_PARAMS, ...PRESETS[e.target.value] })}>
          <option value="">Pick a starting point…</option>
          {Object.keys(PRESETS).map(n => <option key={n} value={n}>{n}</option>)}
        </Select>

        <Accordion multiple defaultValue={['fractal', 'camera', 'light', 'material']} items={sections} />

        <Stack gap="xSmall">
          <Text size="small" tone="muted">Drag to orbit, scroll to zoom. Hold still and it refines.</Text>
          <Text size="small" tone="muted"><Kbd>F</Kbd> fly (WASD, Q/E, scroll for speed)</Text>
          <Text size="small" tone="muted"><Kbd>P</Kbd> hide this panel</Text>
          <Text size="small" tone="muted"><Kbd>X</Kbd> export a video</Text>
        </Stack>
      </Stack>
    </aside>
  );
}
