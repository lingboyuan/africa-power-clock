import { readFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { describe, expect, it } from 'vitest';
import { sortViews } from '../src/components/CountryTable';
import { startOfUtcDay, startOfUtcYear } from '../src/lib/counter';
import { rankingsCsv } from '../src/lib/csv';
import { parseCountries } from '../src/lib/data';
import { approximate, compact, compactSigned, countdown, duration, integer, interval, ordinal, percent, signed } from '../src/lib/formatting';
import { buildSeries } from '../src/lib/history';
import { colorFor, layers, NO_DATA } from '../src/lib/layers';
import { annualRate, countryViews, targetDeadline, totalAt } from '../src/lib/model';
import type { HistoricalFile, Metadata } from '../src/lib/types';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const countries = parseCountries(read('public/data/countries.json'));
const historical: HistoricalFile = read('public/data/historical.json');
const metadata: Metadata = read('public/data/metadata.json');
const listed: { iso3: string }[] = read('config/countries.json');

/** These run against the real published data files, so a bad refresh fails the build. */
describe('published data', () => {
  const now = Date.parse(metadata.processedAt);

  it('accounts for all 54 countries and nothing else', () => {
    expect(countries).toHaveLength(54);
    expect(new Set(countries.map((c) => c.iso3))).toEqual(new Set(listed.map((c) => c.iso3)));
    expect(Object.keys(historical.countries)).toHaveLength(54);
  });

  it('documents any country without data', () => {
    const without = countries.filter((c) => c.baseYear === null).map((c) => c.name);
    expect(metadata.quality.countriesWithoutData).toEqual(without);
  });

  it('agrees with the total Python calculated', () => {
    expect(Math.abs(totalAt(countries, now).deficit - metadata.deficitWhenProcessed)).toBeLessThan(2);
  });

  it('matches the World Bank’s own Sub-Saharan total', () => {
    if (metadata.reconciliation) expect(Math.abs(metadata.reconciliation.differencePct)).toBeLessThan(0.5);
  });

  it('has a deficit of population minus access in every published year', () => {
    const a = historical.africa;
    historical.years.forEach((year, i) => {
      if (a.withoutAccess[i] === null) return;
      expect(Math.abs(a.population[i]! - a.withAccess[i]! - a.withoutAccess[i]!)).toBeLessThanOrEqual(1);
      const summed = Object.values(historical.countries).reduce(
        (sum, c) => (c.accessRate[i] == null ? sum : sum + c.population[i]! * (1 - c.accessRate[i]! / 100)), 0,
      );
      expect(Math.abs(summed - a.withoutAccess[i]!), String(year)).toBeLessThan(60);
    });
  });

  it('stays within bounds to the end of 2030', () => {
    for (let t = now; t <= targetDeadline(); t += 30 * 86_400_000) {
      const s = totalAt(countries, t);
      expect(s.deficit).toBeGreaterThanOrEqual(0);
      expect(s.electrified).toBeLessThanOrEqual(s.population);
    }
  });

  it('joins the charts to the live model without a jump', () => {
    const points = buildSeries(historical, countries, null, 'without');
    const last = points.filter((p) => p.published).at(-1)!;
    const next = points.find((p) => !p.published)!;
    expect(Math.abs(next.y! - last.y!) / last.y!).toBeLessThan(0.05);
    expect(points.at(-1)!.y).toBeCloseTo(totalAt(countries, targetDeadline()).deficit, 0);
  });

  it('gives every country a shape on the map', () => {
    const topology = read('public/maps/africa.topo.json');
    const shapes = new Set((feature(topology, topology.objects.africa) as unknown as { features: { id: string }[] }).features.map((f) => f.id));
    expect(countries.filter((c) => !shapes.has(c.iso3))).toEqual([]);
    expect([...shapes].filter((id) => !countries.some((c) => c.iso3 === id))).toEqual(['ESH']);
  });

  it('ranks, colours, sorts and exports every country', () => {
    const views = countryViews(countries, now);
    const ranked = views.filter((v) => v.rank !== null);
    expect(new Set(ranked.map((v) => v.rank)).size).toBe(ranked.length);
    expect(sortViews(views, 'deficit', false)[0]!.rank).toBe(1);
    expect(sortViews(views, 'rate', true)[0]!.rate).toBe(Math.min(...ranked.map((v) => v.rate)));
    expect(sortViews(views, 'name', true)[0]!.country.name).toBe('Algeria');
    for (const layer of layers) for (const v of ranked) expect(colorFor(layer, v)).not.toBe(NO_DATA);
    expect(ranked.reduce((sum, v) => sum + v.annualChange, 0)).toBeCloseTo(annualRate(countries, now).deficit, 0);

    const lines = rankingsCsv(views, now).trim().split('\n');
    expect(lines).toHaveLength(55);
    expect(lines[1]!.split(',')[0]).toBe('1');
    expect(lines.every((l) => l.split(',').length === lines[0]!.split(',').length)).toBe(true);
  });
});

describe('corrupted data', () => {
  it.each([
    ['nothing', null],
    ['an empty list', { countries: [] }],
    ['a missing number', { countries: [{ ...countries[0], electrified: undefined }] }],
    ['text for a number', { countries: [{ ...countries[0], population: ['1', 2] }] }],
    ['population years that do not line up', { countries: [{ ...countries[0], population: [1] }] }],
  ])('rejects %s', (_name, input) => {
    expect(() => parseCountries(input)).toThrow();
  });
});

describe('formatting', () => {
  it('formats numbers', () => {
    expect(integer(567431783.4)).toBe('567,431,783');
    expect(signed(-15850)).toBe('−15,850');
    expect(signed(0.2)).toBe('0');
    expect(signed(-0.2)).toBe('0');
    expect(compact(567431783)).toBe('567M');
    expect(compact(30_021_591)).toBe('30.0M');
    expect(compact(99_960_000)).toBe('100M');
    expect(compact(999_600)).toBe('1.0M');
    expect(compact(1_596_900_000)).toBe('1.6B');
    expect(compactSigned(2_130_000)).toBe('+2.1M');
    expect(approximate(567431783)).toBe('567 million');
    expect(approximate(-5_785_357)).toBe('5.8 million');
    expect(approximate(15850)).toBe('15,900');
  });

  it('never rounds near-universal access up to 100%', () => {
    expect(percent(0.9999)).toBe('99.9%');
    expect(percent(1)).toBe('100.0%');
    expect(percent(0.0001)).toBe('0.1%');
    expect(percent(0)).toBe('0.0%');
  });

  it('writes time in words', () => {
    expect(duration(134_000)).toBe('2 minutes and 14 seconds');
    expect(duration(0)).toBe('0 seconds');
    expect(duration(3_661_000)).toBe('1 hour, 1 minute and 1 second');
    expect(countdown(90_061_000)).toEqual({ days: 1, clock: '01:01:01' });
    expect(countdown(-5)).toEqual({ days: 0, clock: '00:00:00' });
    expect(interval(15850)).toBe('every 5 seconds');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 54].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '54th']);
  });

  it('uses UTC day and year boundaries', () => {
    const t = Date.parse('2026-12-31T23:30:00-05:00'); // already 2027 in UTC
    expect(new Date(startOfUtcDay(t)).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(new Date(startOfUtcYear(t)).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
