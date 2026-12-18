import type { CountryView } from './model';
import { trajectoryLabel } from './formatting';

const escape = (value: string | number): string => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The table as shown, for every country, stamped with the moment it was calculated. */
export function rankingsCsv(views: CountryView[], ms: number): string {
  const header = [
    'rank', 'iso3', 'country', 'region', 'population_modelled', 'access_rate_pct_modelled', 'without_electricity_modelled',
    'annual_change_without_electricity', 'direction', 'latest_published_access_year', 'latest_published_access_rate_pct', 'estimate_time_utc',
  ];
  const rows = [...views]
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
    .map((v) =>
      v.rank === null
        ? ['', v.country.iso3, v.country.name, v.country.region, '', '', '', '', 'No data', '', '', new Date(ms).toISOString()]
        : [
            v.rank, v.country.iso3, v.country.name, v.country.region, Math.round(v.population), (v.rate * 100).toFixed(2), Math.round(v.deficit),
            Math.round(v.annualChange), trajectoryLabel[v.trajectory].text, v.country.baseYear!, v.country.accessRate!, new Date(ms).toISOString(),
          ],
    );
  return [header, ...rows].map((row) => row.map(escape).join(',')).join('\n') + '\n';
}

export function download(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  // The byte-order mark makes Excel read accented names correctly.
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
