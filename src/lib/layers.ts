import { compactSigned, integer, percent } from './formatting';
import type { CountryView } from './model';

export type LayerId = 'deficit' | 'share' | 'change';

interface Bin {
  /** Upper bound, exclusive. The last bin has none. */
  below: number;
  color: string;
  label: string;
}

export interface Layer {
  id: LayerId;
  name: string;
  legendTitle: string;
  value: (view: CountryView) => number;
  format: (view: CountryView) => string;
  bins: Bin[];
}

/** Lit to unlit: one amber hue that darkens as more people are without electricity. */
const DARKENING = ['#F7E2A6', '#EFBB3C', '#D28A12', '#9E5C10', '#643711', '#2B190C'] as const;
/** Green for a falling deficit, neutral for little change, red for a rising one. */
const DIVERGING = ['#087F5B', '#5CAA90', '#B5D6C9', '#E4E1DA', '#EFC3BA', '#DC8073', '#B93426'] as const;

const bins = (colors: readonly string[], rows: [number, string][]): Bin[] =>
  rows.map(([below, label], i) => ({ below, label, color: colors[i]! }));

export const layers: Layer[] = [
  {
    id: 'deficit',
    name: 'People without electricity',
    legendTitle: 'People without electricity',
    value: (v) => v.deficit,
    format: (v) => integer(v.deficit),
    bins: bins(DARKENING, [
      [1e6, 'Under 1M'], [5e6, '1M to 5M'], [10e6, '5M to 10M'], [20e6, '10M to 20M'], [50e6, '20M to 50M'], [Infinity, 'Over 50M'],
    ]),
  },
  {
    id: 'share',
    name: 'Share without electricity',
    legendTitle: 'Share of population without electricity',
    value: (v) => 1 - v.rate,
    format: (v) => percent(1 - v.rate),
    bins: bins(DARKENING, [
      [0.05, 'Under 5%'], [0.2, '5% to 20%'], [0.4, '20% to 40%'], [0.6, '40% to 60%'], [0.75, '60% to 75%'], [Infinity, 'Over 75%'],
    ]),
  },
  {
    id: 'change',
    name: 'Annual change',
    legendTitle: 'Net change per year in people without electricity',
    value: (v) => v.annualChange,
    format: (v) => `${compactSigned(v.annualChange)} a year`,
    bins: bins(DIVERGING, [
      [-500e3, '↓ Over 500K'], [-100e3, '↓ 100K to 500K'], [-10e3, '↓ 10K to 100K'], [10e3, 'Little change'],
      [100e3, '↑ 10K to 100K'], [500e3, '↑ 100K to 500K'], [Infinity, '↑ Over 500K'],
    ]),
  },
];

export const NO_DATA = '#CFCFCA';

export function colorFor(layer: Layer, view: CountryView | undefined): string {
  if (!view || view.rank === null) return NO_DATA;
  const value = layer.value(view);
  return layer.bins.find((bin) => value < bin.below)?.color ?? NO_DATA;
}
