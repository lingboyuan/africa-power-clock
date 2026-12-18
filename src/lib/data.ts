/** Loads and checks the static data files. A bad file becomes a clear message, never NaN on screen. */
import { useEffect, useState } from 'react';
import { asset } from '../site.config';
import type { CountriesFile, Country, HistoricalFile, Metadata } from './types';

export interface SiteData {
  countries: Country[];
  metadata: Metadata;
  historical: HistoricalFile | null;
}

export type DataState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: SiteData };

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(asset(path));
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isNumberOrNull = (value: unknown) => value === null || isNumber(value);

export function parseCountries(input: unknown): Country[] {
  const file = input as Partial<CountriesFile> | null;
  if (!file || !Array.isArray(file.countries) || file.countries.length === 0) throw new Error('countries.json has no countries');
  for (const c of file.countries) {
    const usable =
      typeof c?.iso3 === 'string' &&
      typeof c.name === 'string' &&
      Array.isArray(c.population) &&
      c.population.every(isNumber) &&
      isNumberOrNull(c.annualPopulation) &&
      isNumberOrNull(c.annualElectrified) &&
      (c.baseYear === null ||
        (isNumber(c.baseYear) &&
          isNumber(c.populationYear) &&
          isNumber(c.electrified) &&
          isNumber(c.accessRate) &&
          c.population.length === c.populationYear - c.baseYear + 1));
    if (!usable) throw new Error(`countries.json has an unusable record: ${c?.iso3 ?? 'unknown'}`);
  }
  if (!file.countries.some((c) => c.baseYear !== null)) throw new Error('countries.json has no country with data');
  return file.countries;
}

function parseHistorical(input: unknown): HistoricalFile {
  const file = input as Partial<HistoricalFile> | null;
  const n = file?.years?.length ?? 0;
  if (!file || n === 0 || !file.countries || file.africa?.withoutAccess?.length !== n) throw new Error('historical.json is incomplete');
  return file as HistoricalFile;
}

function parseMetadata(input: unknown): Metadata {
  const file = input as Partial<Metadata> | null;
  if (!file || !file.retrievedAt || !isNumber(file.latestAccessYear) || !file.quality || !file.sources) throw new Error('metadata.json is incomplete');
  return file as Metadata;
}

export function useSiteData(): DataState {
  const [state, setState] = useState<DataState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    const historical = fetchJson('data/historical.json').then(parseHistorical).catch(() => null);
    Promise.all([
      fetchJson('data/countries.json').then(parseCountries),
      fetchJson('data/metadata.json').then(parseMetadata),
      historical,
    ])
      .then(([countries, metadata, history]) => {
        if (active) setState({ status: 'ready', data: { countries, metadata, historical: history } });
      })
      .catch((error: Error) => {
        if (active) setState({ status: 'error', message: error.message });
      });
    return () => {
      active = false;
    };
  }, []);
  return state;
}
