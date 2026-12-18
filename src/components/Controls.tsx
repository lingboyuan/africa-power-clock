import { useId } from 'react';
import { usePaused } from '../lib/counter';
import type { Country } from '../lib/types';

interface SegmentedProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Native radio buttons, so arrow keys and screen readers work without extra code. */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

interface CountrySelectProps {
  label: string;
  countries: Country[];
  value: string | null;
  onChange: (iso3: string | null) => void;
  allLabel?: string;
}

export function CountrySelect({ label, countries, value, onChange, allLabel = 'All of Africa' }: CountrySelectProps) {
  const sorted = [...countries].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(event) => onChange(event.target.value || null)}>
        <option value="">{allLabel}</option>
        {sorted.map((c) => (
          <option key={c.iso3} value={c.iso3}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PauseButton() {
  const [paused, toggle] = usePaused();
  return (
    <button type="button" className="text-button" onClick={toggle}>
      {paused ? 'Resume counters' : 'Pause counters'}
    </button>
  );
}
