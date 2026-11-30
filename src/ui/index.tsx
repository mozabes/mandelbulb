import { createRoot } from 'react-dom/client';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { ParameterPanel } from './ParameterPanel.js';
import type { MandelbulbParams } from '../params.js';

// paramsRef is the bridge between React state and the RAF loop in main.ts.
// The loop reads paramsRef.current every tick; React writes to it on change.
export const paramsRef: { current: MandelbulbParams } = { current: null! };

// Status line (sample count etc.) pushed from the render loop.
let status = '';
const listeners = new Set<() => void>();
export function setStatus(s: string) { status = s; listeners.forEach(l => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function App({ initial }: { initial: MandelbulbParams }) {
  const [params, setParams]   = useState<MandelbulbParams>(initial);
  const [visible, setVisible] = useState(true);
  const statusText = useSyncExternalStore(subscribe, () => status);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'p' || e.key === 'P') setVisible(v => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const change = (p: MandelbulbParams) => { paramsRef.current = p; setParams(p); };

  return (
    <>
      {visible && <ParameterPanel params={params} onChange={change} />}
      <div style={statusStyle}>{statusText}</div>
    </>
  );
}

const statusStyle: React.CSSProperties = {
  position: 'fixed', right: 12, bottom: 10, zIndex: 100,
  font: '11px monospace', color: 'rgba(208,200,240,0.7)', pointerEvents: 'none',
};

export function mountUI(initial: MandelbulbParams) {
  paramsRef.current = initial;
  createRoot(document.getElementById('ui')!).render(<App initial={initial} />);
}
