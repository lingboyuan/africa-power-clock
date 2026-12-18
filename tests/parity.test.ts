import { describe, expect, it } from 'vitest';
import { stateAt, yearPosition } from '../src/lib/model';
import type { Country } from '../src/lib/types';
import fixture from './fixtures/parity.json';

/** The browser and the backtest must be running the same model. */
describe('TypeScript model matches the Python model', () => {
  it('places moments at the same point in the model year', () => {
    fixture.moments.forEach((ms, i) => expect(yearPosition(ms)).toBeCloseTo(fixture.positions[i]!, 9));
  });

  it.each(fixture.cases.map((c) => [c.country.iso3, c] as const))('%s', (_name, testCase) => {
    fixture.moments.forEach((ms, i) => {
      const actual = stateAt(testCase.country as Country, ms)!;
      const [population, electrified, deficit] = testCase.expected[i]!;
      expect(Math.abs(actual.population - population!)).toBeLessThan(1e-3);
      expect(Math.abs(actual.electrified - electrified!)).toBeLessThan(1e-3);
      expect(Math.abs(actual.deficit - deficit!)).toBeLessThan(1e-3);
    });
  });
});
