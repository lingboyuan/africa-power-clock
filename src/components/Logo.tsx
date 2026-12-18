import { AFRICA_PATH, BOLT_PATH, TICKS } from '../lib/logo';

/** A clock face around the continent. Its two hands form a lightning bolt. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      {TICKS.map((t) => <path key={t} d={t} stroke="currentColor" strokeWidth="2.5" />)}
      <path d={AFRICA_PATH} fill="currentColor" />
      <path d={BOLT_PATH} fill="var(--amber, #E9A300)" stroke="var(--logo-gap, #FAF9F6)" strokeWidth="1.8" strokeLinejoin="round" paintOrder="stroke" />
    </svg>
  );
}
