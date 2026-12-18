import type { Trajectory } from './model';

const LOCALE = 'en-GB';
const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const MINUS = '\u2212';

/** 567,431,895 */
export const integer = (value: number): string => whole.format(Math.round(value) || 0).replace('-', MINUS);

/** +93,456 or −15,850. Zero has no sign. */
export function signed(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${integer(rounded)}` : integer(rounded);
}

/** 567M, 30.0M, 15.8K, 940. `trim` drops a trailing .0, for chart axes. */
export function compact(value: number, trim = false): string {
  const size = Math.abs(value);
  const sign = value < 0 && Math.round(size) > 0 ? MINUS : '';
  const scaled = (divisor: number, suffix: string) => {
    const n = size / divisor;
    const text = n.toFixed(n >= 99.95 ? 0 : 1);
    return `${sign}${trim ? text.replace(/\.0$/, '') : text}${suffix}`;
  };
  if (size >= 999_500_000) return scaled(1e9, 'B');
  if (size >= 999_500) return scaled(1e6, 'M');
  if (size >= 1_000) return scaled(1e3, 'K');
  return `${sign}${Math.round(size)}`;
}

export const axisNumber = (value: number): string => compact(value, true);

export const compactSigned = (value: number): string => (Math.round(value) > 0 ? `+${compact(value)}` : compact(value));

/** A share between 0 and 1 as 64.5%. Never rounds a near miss up to 100% or down to 0%. */
export function percent(share: number, digits = 1): string {
  const step = 10 ** -digits;
  let value = share * 100;
  if (share < 1 && value > 100 - step / 2) value = 100 - step;
  if (share > 0 && value < step / 2) value = step;
  return `${value.toFixed(digits)}%`;
}

/** Rounded prose for headlines and screen readers: "567 million", "15,800". */
export function approximate(value: number): string {
  const size = Math.abs(value);
  if (size >= 999.5e6) return `${(size / 1e9).toFixed(2)} billion`;
  if (size >= 10e6) return `${Math.round(size / 1e6)} million`;
  if (size >= 1e6) return `${(size / 1e6).toFixed(1)} million`;
  if (size >= 1000) return whole.format(Math.round(size / 100) * 100);
  return whole.format(Math.round(size));
}

/** "2 minutes and 14 seconds" */
export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const parts: [number, string][] = [
    [Math.floor(total / 3600), 'hour'],
    [Math.floor((total % 3600) / 60), 'minute'],
    [total % 60, 'second'],
  ];
  const shown = parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`);
  if (shown.length === 0) return '0 seconds';
  return shown.length === 1 ? shown[0]! : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

export function countdown(ms: number): { days: number; clock: string } {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    days: Math.floor(total / 86400),
    clock: `${pad(Math.floor((total % 86400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`,
  };
}

/** How often the total moves by one person, e.g. "every 5 seconds". */
export function interval(perDay: number): string {
  const rate = Math.abs(perDay);
  if (rate < 1) return 'less than once a day';
  const seconds = 86400 / rate;
  const say = (n: number, unit: string) => (n === 1 ? `every ${unit}` : `every ${n} ${unit}s`);
  if (seconds < 1.5) return 'every second';
  if (seconds < 90) return say(Math.round(seconds), 'second');
  if (seconds < 5400) return say(Math.round(seconds / 60), 'minute');
  return say(Math.round(seconds / 3600), 'hour');
}

export const date = (value: string | number): string =>
  new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));

export function ordinal(n: number): string {
  const rest = n % 100;
  const suffix = rest >= 11 && rest <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Colour is always paired with one of these symbols and a word. */
export const direction = (change: number): { symbol: string; word: string; tone: 'down' | 'up' | 'flat' } =>
  Math.round(change) < 0
    ? { symbol: '↓', word: 'fewer', tone: 'down' }
    : Math.round(change) > 0
      ? { symbol: '↑', word: 'more', tone: 'up' }
      : { symbol: '=', word: 'no change', tone: 'flat' };

export const trajectoryLabel: Record<Trajectory, { symbol: string; text: string; tone: 'down' | 'up' | 'flat' }> = {
  improving: { symbol: '↓', text: 'Deficit falling', tone: 'down' },
  worsening: { symbol: '↑', text: 'Deficit rising', tone: 'up' },
  steady: { symbol: '=', text: 'Broadly steady', tone: 'flat' },
  universal: { symbol: '•', text: 'Universal access', tone: 'flat' },
};
