import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { ParameterPanel } from './ParameterPanel.js';
import type { MandelbulbParams } from '../params.js';

// paramsRef is the bridge between React state and the RAF loop in main.ts.
// The loop reads paramsRef.current every tick; React writes to it on change.
export const paramsRef: { current: MandelbulbParams } = { current: null! };

function App({ initial }: { initial: MandelbulbParams }) {
  const [params, setParams]   = useState<MandelbulbParams>(initial);
  const [quality, setQuality] = useState<'preview' | 'render'>('preview');
  const [visible, setVisible] = useState(true);

  // Keep paramsRef in sync whenever React state changes.
  useEffect(() => { paramsRef.current = params; }, [params]);

  // P key toggles the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'p' || e.key === 'P') setVisible(v => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!visible) return null;
  return (
    <ParameterPanel
      params={params}
      quality={quality}
      onChange={p => { paramsRef.current = p; setParams(p); }}
      onQualityChange={setQuality}
    />
  );
}

export function mountUI(initial: MandelbulbParams) {
  paramsRef.current = initial;
  const root = createRoot(document.getElementById('ui')!);
  root.render(<App initial={initial} />);
}
