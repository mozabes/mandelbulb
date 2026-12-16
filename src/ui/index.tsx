import { createRoot } from 'react-dom/client';
import { useState, useSyncExternalStore } from 'react';
import { Text, useHotkeys } from '@mozabes/ygg-ui';
import '@mozabes/ygg-ui/styles';
import './theme.css';
import { ParameterPanel } from './ParameterPanel.js';
import { ExportPanel, type RunExport } from './ExportPanel.js';
import type { MandelbulbParams } from '../params.js';
import styles from './ui.module.css';

// paramsRef is the bridge between React state and the RAF loop in main.ts.
// The loop reads paramsRef.current every tick; React writes to it on change.
export const paramsRef: { current: MandelbulbParams } = { current: null! };

// Status line (sample count etc.) pushed from the render loop.
let status = '';
const listeners = new Set<() => void>();
export function setStatus(s: string) { status = s; listeners.forEach(l => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function App({ initial, onExport }: { initial: MandelbulbParams; onExport: RunExport }) {
  const [params, setParams]       = useState<MandelbulbParams>(initial);
  const [visible, setVisible]     = useState(true);
  const [exporting, setExporting] = useState(false);
  const statusText = useSyncExternalStore(subscribe, () => status);

  useHotkeys({
    p: () => setVisible(v => !v),
    x: () => setExporting(v => !v),
  });

  const change = (p: MandelbulbParams) => { paramsRef.current = p; setParams(p); };

  return (
    <>
      {visible && <ParameterPanel params={params} onChange={change} />}
      {/* Kept mounted while hidden, so closing it doesn't lose a render in progress. */}
      <div hidden={!exporting}><ExportPanel onExport={onExport} onClose={() => setExporting(false)} /></div>
      <Text as="div" size="xSmall" tone="muted" mono className={styles.status}>{statusText}</Text>
    </>
  );
}

export function mountUI(initial: MandelbulbParams, onExport: RunExport) {
  paramsRef.current = initial;
  createRoot(document.getElementById('ui')!).render(<App initial={initial} onExport={onExport} />);
}
