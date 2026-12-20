import { describe, expect, it } from 'vitest';
import { addDays, toInstant } from './dates';

describe('civil dates and local time validation', () => {
  it('preserves civil dates at month, leap-year and year boundaries', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2011-12-29', 1)).toBe('2011-12-30');
  });
  it('rejects impossible dates and invalid time strings instead of rolling forward', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow();
    expect(() => addDays('', 1)).toThrow();
    expect(() => toInstant('2026-02-30T09:00')).toThrow();
    expect(() => toInstant('2026-12-20T24:00')).toThrow();
  });
});
