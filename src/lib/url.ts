/** The selected country lives in the address (?country=NGA) so that it can be shared. */
const KEY = 'country';

export function readCountryFromUrl(valid: (iso3: string) => boolean): string | null {
  const value = new URLSearchParams(window.location.search).get(KEY)?.toUpperCase() ?? null;
  return value && valid(value) ? value : null;
}

export function urlFor(iso3: string | null): string {
  const url = new URL(window.location.href);
  url.hash = '';
  if (iso3) url.searchParams.set(KEY, iso3);
  else url.searchParams.delete(KEY);
  return url.toString();
}

export function writeCountryToUrl(iso3: string | null) {
  try {
    window.history.replaceState(null, '', urlFor(iso3));
  } catch {
    // Some embedded views forbid history changes. Selection still works.
  }
}
