export type FitStatus = 'ok' | 'short-history' | 'constant-rate' | 'no-data';

/** One country's fitted parameters, produced by scripts/process_data.py. */
export interface Country {
  iso3: string;
  name: string;
  region: string;
  status: FitStatus;
  baseYear: number | null;
  accessRate: number | null;
  electrified: number | null;
  populationYear: number | null;
  /** Published mid-year population, baseYear to populationYear inclusive. */
  population: number[];
  universal: boolean;
  annualPopulation: number | null;
  annualElectrified: number | null;
  changesUsed: number;
}

export interface CountriesFile {
  schemaVersion: number;
  modelVersion: string;
  countries: Country[];
}

type Series = (number | null)[];

export interface HistoricalFile {
  years: number[];
  countries: Record<string, { population: Series; accessRate: Series }>;
  africa: {
    population: Series;
    withAccess: Series;
    withoutAccess: Series;
    accessRate: Series;
    countries: Series;
    populationAllCountries: Series;
  };
}

export interface Metadata {
  modelVersion: string;
  model: { weights: number[]; minAnnualChanges: number; targetYear: number; staleAfterYears: number };
  retrievedAt: string;
  processedAt: string;
  latestAccessYear: number;
  latestPopulationYear: number;
  deficitWhenProcessed: number;
  sources: { code: string; name: string; page: string; request: string; sourceLastUpdated: string | null }[];
  licence: string;
  licenceUrl: string;
  reconciliation: {
    year: number;
    region: string;
    countries: number;
    publishedDeficit: number;
    recomputedDeficit: number;
    differencePct: number;
  } | null;
  quality: {
    countriesExpected: number;
    countriesWithData: number;
    countriesWithoutData: string[];
    countriesOnFallback: { iso3: string; name: string; status: FitStatus; changesUsed: number }[];
    countriesBehindLatestYear: { iso3: string; name: string; latestYear: number }[];
    missingYears: { iso3: string; name: string; yearsWithoutAccessRate: number[] }[];
    largeRecentJumps: { iso3: string; name: string; year: number; changePoints: number }[];
  };
}

export interface Backtest {
  /** The method the site uses. */
  used: string;
  firstOrigin: number;
  lastOrigin: number;
  lastYear: number;
  methods: {
    method: string;
    label: string;
    horizons: {
      horizon: number;
      tests: number;
      meanAbsErrorPct: number;
      meanErrorPct: number;
      maxAbsErrorPct: number;
      countryErrorPoints: number;
      directionCorrect: number;
    }[];
  }[];
  sensitivity: { method: string; label: string; deficit: number; annualChange: number; dailyChange: number }[];
}
