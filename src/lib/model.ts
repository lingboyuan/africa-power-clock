/**
 * Evaluates the fitted model at a moment in time.
 *
 * Fitting (weights, baselines, annual changes) happens once, in
 * scripts/model.py. This file only answers "what does the model say at time t?"
 * and derives every figure on the site from that one answer, so the figures
 * cannot disagree with each other. tests/parity.test.ts holds it to the Python
 * version.
 */
import config from '../../config/model.json';
import type { Country } from './types';

export const DAY_MS = 86_400_000;

export interface State {
  population: number;
  electrified: number;
  deficit: number;
}

export type Trajectory = 'improving' | 'worsening' | 'steady' | 'universal';

const ZERO: State = { population: 0, electrified: 0, deficit: 0 };

/** Start of the model year: 1 July, 00:00 UTC. Published values sit on this date. */
export const referenceDate = (year: number): number => Date.UTC(year, config.referenceMonth - 1, config.referenceDay);

/** Midnight UTC at the end of the target year, i.e. the first instant of the next one. */
export const targetDeadline = (): number => Date.UTC(config.targetYear + 1, 0, 1);

function referenceYear(ms: number): number {
  const year = new Date(ms).getUTCFullYear();
  return ms >= referenceDate(year) ? year : year - 1;
}

/** Days between the two reference dates around a moment: 365, or 366 across 29 February. */
export function daysInReferenceYear(ms: number): number {
  const year = referenceYear(ms);
  return (referenceDate(year + 1) - referenceDate(year)) / DAY_MS;
}

/** A moment as a fractional model year: 2026.5 is halfway from 1 July 2026 to 1 July 2027. */
export function yearPosition(ms: number): number {
  const year = referenceYear(ms);
  const start = referenceDate(year);
  return year + (ms - start) / (referenceDate(year + 1) - start);
}

export const hasData = (country: Country): boolean => country.baseYear !== null;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Population, electrified population and deficit for one country. Null without data. */
export function stateAtPosition(country: Country, at: number): State | null {
  const { baseYear, populationYear, population: published } = country;
  if (baseYear === null || populationYear === null || published.length === 0) return null;
  const position = Math.max(at, baseYear);

  let population: number;
  if (position >= populationYear) {
    const last = published[published.length - 1]!;
    population = last + (country.annualPopulation ?? 0) * (position - populationYear);
  } else {
    const index = Math.floor(position - baseYear);
    const fraction = position - baseYear - index;
    const from = published[index]!;
    population = from + (published[index + 1]! - from) * fraction;
  }
  population = Math.max(0, population);

  let electrified: number;
  if (country.universal) {
    // Population growth alone must not create a deficit where there was none.
    electrified = population;
  } else if (country.annualElectrified === null) {
    electrified = (population * (country.accessRate ?? 0)) / 100;
  } else {
    electrified = (country.electrified ?? 0) + country.annualElectrified * (position - baseYear);
  }
  electrified = clamp(electrified, 0, population);

  return { population, electrified, deficit: population - electrified };
}

export const stateAt = (country: Country, ms: number): State | null => stateAtPosition(country, yearPosition(ms));

/** Sum of unrounded country values. Countries without data add nothing. */
export function totalAtPosition(countries: Country[], position: number): State {
  return countries.reduce<State>((sum, country) => {
    const s = stateAtPosition(country, position);
    return s
      ? { population: sum.population + s.population, electrified: sum.electrified + s.electrified, deficit: sum.deficit + s.deficit }
      : sum;
  }, ZERO);
}

export const totalAt = (countries: Country[], ms: number): State => totalAtPosition(countries, yearPosition(ms));

export function subtract(a: State, b: State): State {
  return { population: a.population - b.population, electrified: a.electrified - b.electrified, deficit: a.deficit - b.deficit };
}

/** Modelled change between two moments, summed over countries. */
export const changeBetween = (countries: Country[], from: number, to: number): State =>
  subtract(totalAt(countries, to), totalAt(countries, from));

/** Current pace per day: the modelled change over the 24 hours up to now. */
export const dailyRate = (countries: Country[], ms: number): State => changeBetween(countries, ms - DAY_MS, ms);

/** Current pace per year: the daily pace times the days in this model year. */
export function annualRate(countries: Country[], ms: number): State {
  const daily = dailyRate(countries, ms);
  const days = daysInReferenceYear(ms);
  return { population: daily.population * days, electrified: daily.electrified * days, deficit: daily.deficit * days };
}

/**
 * Round a change for display so that the three figures still add up:
 * population change = electrified change + deficit change, in whole people.
 */
export function roundConsistently(change: State): State {
  // "|| 0" turns negative zero into zero.
  const population = Math.round(change.population) || 0;
  const deficit = Math.round(change.deficit) || 0;
  return { population, deficit, electrified: population - deficit };
}

export const accessRate = (s: State): number => (s.population > 0 ? s.electrified / s.population : 0);

/** Small moves are called steady rather than dressed up as a trend. */
export function trajectory(annualDeficitChange: number, s: State, universal = false): Trajectory {
  if (universal || s.deficit === 0) return 'universal';
  if (Math.abs(annualDeficitChange) < s.population * config.steadyThresholdShareOfPopulation) return 'steady';
  return annualDeficitChange < 0 ? 'improving' : 'worsening';
}

export interface CountryView extends State {
  country: Country;
  rate: number;
  annualChange: number;
  trajectory: Trajectory;
  /** 1 = largest deficit. Null without data. */
  rank: number | null;
}

/** Everything the map, the table and the country panel need, for one moment. */
export function countryViews(countries: Country[], ms: number): CountryView[] {
  const views = countries.map((country): CountryView => {
    const s = stateAt(country, ms);
    if (!s) return { country, ...ZERO, rate: NaN, annualChange: NaN, trajectory: 'steady', rank: null };
    const annualChange = annualRate([country], ms).deficit;
    return { country, ...s, rate: accessRate(s), annualChange, trajectory: trajectory(annualChange, s, country.universal), rank: 0 };
  });
  views
    .filter((v) => v.rank !== null)
    .sort((a, b) => b.deficit - a.deficit || a.country.name.localeCompare(b.country.name))
    .forEach((v, i) => {
      v.rank = i + 1;
    });
  return views;
}

export interface RoadToTarget {
  targetYear: number;
  passed: boolean;
  msLeft: number;
  daysLeft: number;
  deficitNow: number;
  /** Modelled deficit at the deadline. */
  deficitAtDeadline: number;
  /** People per day. Positive means the deficit is falling. */
  currentReduction: number;
  /** People per day needed to reach zero at the deadline. Null once it has passed. */
  requiredReduction: number | null;
  /** Required over current. Null when the deficit is not falling or the deadline has passed. */
  acceleration: number | null;
}

export function roadToTarget(countries: Country[], ms: number): RoadToTarget {
  const deadline = targetDeadline();
  const msLeft = Math.max(0, deadline - ms);
  const passed = msLeft === 0;
  const daysLeft = msLeft / DAY_MS;
  const deficitNow = totalAt(countries, ms).deficit;
  const currentReduction = -dailyRate(countries, ms).deficit;
  const requiredReduction = passed ? null : deficitNow / daysLeft;
  return {
    targetYear: config.targetYear,
    passed,
    msLeft,
    daysLeft,
    deficitNow,
    deficitAtDeadline: totalAt(countries, deadline).deficit,
    currentReduction,
    requiredReduction,
    acceleration: requiredReduction !== null && currentReduction > 0 && deficitNow > 0 ? requiredReduction / currentReduction : null,
  };
}
