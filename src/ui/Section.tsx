import { useState } from 'react';

interface SectionProps {
  title:    string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

export function Section({ title, children, defaultOpen = true }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ marginBottom: 8 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', background: 'none', border: 'none',
          borderBottom: '1px solid rgba(160,120,255,0.15)', padding: '6px 0',
          color: '#c0b8e8', fontSize: 11, fontFamily: 'monospace',
          letterSpacing: '0.08em', textTransform: 'uppercase', cursor: 'pointer',
          display: 'flex', justifyContent: 'space-between',
        }}
      >
        {title}
        <span style={{ opacity: 0.5 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && <div style={{ paddingTop: 10 }}>{children}</div>}
    </div>
  );
}
