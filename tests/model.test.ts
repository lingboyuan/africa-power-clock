import { describe, expect, it } from 'vitest';
import {
  annualRate, changeBetween, countryViews, DAY_MS, dailyRate, daysInReferenceYear, referenceDate, roadToTarget, roundConsistently,
  stateAt, targetDeadline, totalAt, trajectory, yearPosition,
} from '../src/lib/model';
import type { Country } from '../src/lib/types';

/** SYNTHETIC country: 1,000,000 people, half with electricity at mid-2024. */
const make = (over: Partial<Country> = {}): Country => ({
  iso3: 'TST', name: 'Test', region: 'Synthetic', status: 'ok', baseYear: 2024, accessRate: 50, electrified: 500_000,
  populationYear: 2025, population: [1_000_000, 1_030_000], universal: false, annualPopulation: 30_000, annualElectrified: 40_000,
  changesUsed: 5, ...over,
});
const at = (iso: string) => Date.parse(iso);

describe('time', () => {
  it('puts reference dates on 1 July UTC', () => {
    expect(new Date(referenceDate(2024)).toISOString()).toBe('2024-07-01T00:00:00.000Z');
    expect(yearPosition(referenceDate(2026))).toBe(2026);
  });

  it('counts 366 days in a model year that contains 29 February', () => {
    expect(daysInReferenceYear(at('2026-12-18T00:00:00Z'))).toBe(365);
    expect(daysInReferenceYear(at('2027-12-18T00:00:00Z'))).toBe(366);
    expect(daysInReferenceYear(at('2028-06-30T23:59:59Z'))).toBe(366);
    expect(daysInReferenceYear(at('2028-07-01T00:00:00Z'))).toBe(365);
  });

  it('spreads a leap model year evenly and lands exactly on the next reference date', () => {
    expect(yearPosition(referenceDate(2027) + 183 * DAY_MS)).toBeCloseTo(2027.5, 12);
    const country = make();
    const before = stateAt(country, referenceDate(2028) - 1)!;
    const after = stateAt(country, referenceDate(2028))!;
    expect(after.deficit - before.deficit).toBeCloseTo(0, 3);
    expect(after.population).toBeCloseTo(1_030_000 + 3 * 30_000, 6);
  });

  it('gives the same daily change on 28, 29 February and 1 March', () => {
    const c = [make()];
    const days = ['2028-02-28', '2028-02-29', '2028-03-01'].map((d) => dailyRate(c, at(`${d}T12:00:00Z`)).deficit);
    expect(days[1]).toBeCloseTo(days[0]!, 6);
    expect(days[2]).toBeCloseTo(days[0]!, 6);
  });
});

describe('one country', () => {
  it('returns published values on reference dates and interpolates between them', () => {
    const country = make();
    expect(stateAt(country, referenceDate(2024))).toEqual({ population: 1_000_000, electrified: 500_000, deficit: 500_000 });
    expect(stateAt(country, referenceDate(2025))!.population).toBe(1_030_000);
    const middle = (referenceDate(2024) + referenceDate(2025)) / 2;
    expect(stateAt(country, middle)!.population).toBeCloseTo(1_015_000, 6);
  });

  it('always has deficit = population - electrified', () => {
    for (let day = 0; day < 3000; day += 17) {
      const s = stateAt(make(), referenceDate(2024) + day * DAY_MS)!;
      expect(s.population - s.electrified).toBeCloseTo(s.deficit, 6);
    }
  });

  it('handles a rising deficit', () => {
    const country = make({ annualElectrified: 10_000 });
    expect(dailyRate([country], at('2026-12-18T00:00:00Z')).deficit).toBeGreaterThan(0);
    const view = countryViews([country], at('2026-12-18T00:00:00Z'))[0]!;
    expect(view.trajectory).toBe('worsening');
  });

  it('stops at universal access instead of overshooting', () => {
    const country = make({ annualElectrified: 300_000 });
    const s = stateAt(country, at('2030-01-01T00:00:00Z'))!;
    expect(s.deficit).toBe(0);
    expect(s.electrified).toBe(s.population);
  });

  it('keeps a universal country at zero however fast its population grows', () => {
    const country = make({ universal: true, accessRate: 100, electrified: 1_000_000, annualPopulation: 90_000, annualElectrified: 10 });
    expect(stateAt(country, at('2040-01-01T00:00:00Z'))!.deficit).toBe(0);
    expect(annualRate([country], at('2026-12-18T00:00:00Z')).deficit).toBe(0);
  });

  it('never lets population or electrified population go negative', () => {
    const s = stateAt(make({ annualPopulation: -400_000, annualElectrified: -400_000 }), at('2045-01-01T00:00:00Z'))!;
    expect(s).toEqual({ population: 0, electrified: 0, deficit: 0 });
  });

  it('holds the access rate when there is no trend to use', () => {
    const s = stateAt(make({ status: 'constant-rate', annualElectrified: null }), at('2029-01-01T00:00:00Z'))!;
    expect(s.electrified / s.population).toBeCloseTo(0.5, 12);
  });

  it('gives nothing, rather than zero, for a country without data', () => {
    const none = make({ status: 'no-data', baseYear: null, populationYear: null, population: [], accessRate: null, electrified: null });
    expect(stateAt(none, at('2026-12-18T00:00:00Z'))).toBeNull();
    const views = countryViews([none, make({ iso3: 'TS2' })], at('2026-12-18T00:00:00Z'));
    expect(views[0]!.rank).toBeNull();
    expect(views[1]!.rank).toBe(1);
  });
});

describe('aggregation', () => {
  const now = at('2026-12-18T21:51:00Z');
  const countries = [make(), make({ iso3: 'B', annualElectrified: 1_234 }), make({ iso3: 'C', universal: true })];

  it('sums countries before rounding', () => {
    const total = totalAt(countries, now);
    const summed = countries.reduce((sum, c) => sum + stateAt(c, now)!.deficit, 0);
    expect(total.deficit).toBeCloseTo(summed, 6);
    expect(total.population - total.electrified).toBeCloseTo(total.deficit, 4);
  });

  it('adds changes over adjoining periods', () => {
    const midnight = at('2026-12-18T00:00:00Z');
    const january = at('2026-01-01T00:00:00Z');
    const whole = changeBetween(countries, january, now).deficit;
    const parts = changeBetween(countries, january, midnight).deficit + changeBetween(countries, midnight, now).deficit;
    expect(whole).toBeCloseTo(parts, 4);
  });

  it('depends only on the timestamp, so a refresh cannot reset it', () => {
    expect(totalAt(countries, now)).toEqual(totalAt(structuredClone(countries), now));
  });

  it('rounds the three changes so that they still add up', () => {
    for (const [population, electrified] of [[10.5, 4.5], [0.4, 0.6], [127.49, 159.51], [3.5, 3.5]] as const) {
      const r = roundConsistently({ population, electrified, deficit: population - electrified });
      expect(r.population - r.electrified).toBe(r.deficit);
      expect(Math.abs(r.electrified - electrified)).toBeLessThanOrEqual(1);
    }
  });
});

describe('trajectory', () => {
  const s = { population: 1_000_000, electrified: 400_000, deficit: 600_000 };
  it('labels small moves as steady', () => {
    expect(trajectory(-499, s)).toBe('steady');
    expect(trajectory(499, s)).toBe('steady');
    expect(trajectory(-5000, s)).toBe('improving');
    expect(trajectory(5000, s)).toBe('worsening');
    expect(trajectory(0, { ...s, deficit: 0 })).toBe('universal');
  });
});

describe('road to the target year', () => {
  const now = at('2026-12-18T00:00:00Z');

  it('ends at the last instant of 2030', () => {
    expect(new Date(targetDeadline() - 1).toISOString()).toBe('2030-12-31T23:59:59.999Z');
  });

  it('needs the whole deficit to close in the days that remain', () => {
    const road = roadToTarget([make()], now);
    expect(road.daysLeft).toBe((Date.UTC(2031, 0, 1) - now) / DAY_MS);
    expect(road.requiredReduction! * road.daysLeft).toBeCloseTo(road.deficitNow, 4);
    expect(road.acceleration).toBeCloseTo(road.requiredReduction! / road.currentReduction, 10);
  });

  it('gives no multiplier when the deficit is rising', () => {
    const road = roadToTarget([make({ annualElectrified: 1000 })], now);
    expect(road.currentReduction).toBeLessThan(0);
    expect(road.acceleration).toBeNull();
    expect(road.requiredReduction).toBeGreaterThan(0);
  });

  it('gives no multiplier when there is no deficit', () => {
    expect(roadToTarget([make({ universal: true })], now).acceleration).toBeNull();
  });

  it('stays finite once the deadline has passed', () => {
    for (const moment of [targetDeadline(), targetDeadline() + 400 * DAY_MS]) {
      const road = roadToTarget([make()], moment);
      expect(road).toMatchObject({ passed: true, msLeft: 0, daysLeft: 0, requiredReduction: null, acceleration: null });
      expect(Number.isFinite(road.deficitAtDeadline)).toBe(true);
    }
  });
});
