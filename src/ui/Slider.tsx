interface SliderProps {
  label:    string;
  min:      number;
  max:      number;
  step:     number;
  value:    number;
  decimals?: number;
  onChange: (v: number) => void;
}

export function Slider({ label, min, max, step, value, decimals = 2, onChange }: SliderProps) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ color: '#a09ac8', fontSize: 11, letterSpacing: '0.04em' }}>{label}</span>
        <span style={{ color: '#d0c8f0', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
          {value.toFixed(decimals)}
        </span>
      </div>
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: '#7040e0', height: 3, cursor: 'pointer' }}
      />
    </div>
  );
}
