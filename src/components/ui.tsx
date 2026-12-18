import type { ReactNode } from 'react';
import type { SeasonNote } from '../lib/season';

export function Stepper({
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  return (
    <div className="stepper">
      <button type="button" aria-label="weniger" disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
        −
      </button>
      <span className="stepper-value">
        {format ? format(value) : value}
        {unit ? ` ${unit}` : ''}
      </span>
      <button type="button" aria-label="mehr" disabled={value >= max} onClick={() => onChange(clamp(value + step))}>
        +
      </button>
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  className?: string;
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className={`segmented ${className ?? ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden />
      <span>{label}</span>
    </label>
  );
}

export function NoteCard({ note }: { note: SeasonNote }) {
  return (
    <div className={`note note-${note.level}`}>
      <span className="note-icon" aria-hidden>
        {note.icon}
      </span>
      <div>
        <strong>{note.title}</strong>
        <p>{note.text}</p>
      </div>
    </div>
  );
}
