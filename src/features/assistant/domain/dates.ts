import { en, type ParsedResult } from 'chrono-node';
import { addDays, localDate, toInstant } from '../../calendar/domain/dates';
import type { TimeSlot } from '../../calendar/domain/CalendarService';

type Components = ParsedResult['start'];

export interface DateSelection {
  date?: string;
  time?: string;
  offset?: number;
  endDate?: string;
  endTime?: string;
  endOffset?: number;
  part?: 'morning' | 'afternoon' | 'evening';
  ambiguousTime?: boolean;
}

const dayParts = {
  morning: ['08:00', '12:00'],
  afternoon: ['12:00', '17:00'],
  evening: ['17:00', '21:00'],
} as const;

const pad = (n: number) => String(n).padStart(2, '0');

function dateFrom(components: Components): string {
  return `${String(components.get('year')).padStart(4, '0')}-${pad(components.get('month')!)}-${pad(components.get('day')!)}`;
}

function timeFrom(components: Components): string | undefined {
  return components.isCertain('hour')
    ? `${pad(components.get('hour')!)}:${pad(components.get('minute') ?? 0)}`
    : undefined;
}

function hasDate(components: Components) {
  return (['day', 'month', 'year', 'weekday'] as const).some((part) =>
    components.isCertain(part),
  );
}

function periodRange(part: string, unit: string, now: Date): DateSelection {
  const shift = part === 'next' ? 1 : part === 'last' ? -1 : 0;
  const start = new Date(now);
  start.setHours(12, 0, 0, 0);
  if (unit === 'month') {
    start.setDate(1);
    start.setMonth(start.getMonth() + shift);
    const end = new Date(start);
    end.setMonth(end.getMonth() + 1, 0);
    return { date: localDate(start), endDate: localDate(end) };
  }
  const monday = addDays(
    localDate(start),
    -((start.getDay() + 6) % 7) + shift * 7,
  );
  return unit === 'weekend'
    ? { date: addDays(monday, 5), endDate: addDays(monday, 6) }
    : { date: monday, endDate: addDays(monday, 6) };
}

export function extractDate(
  text: string,
  now: Date,
): { when?: DateSelection; remainder: string } {
  for (const match of text.matchAll(
    /(?:^|[^\d-])\b(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?\b/g,
  )) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (
      first > 0 &&
      second > 0 &&
      first <= 12 &&
      second <= 12 &&
      first !== second
    )
      throw new Error(
        'That numeric date is ambiguous. Use a month name or YYYY-MM-DD.',
      );
  }
  const period = /\b(this|next|last)\s+(weekend|week|month)\b/i.exec(text);
  if (period) {
    const remainder =
      text.slice(0, period.index) + text.slice(period.index + period[0].length);
    if (en.casual.parse(remainder, now).length)
      throw new Error('Please specify one continuous date range.');
    return {
      when: periodRange(period[1].toLowerCase(), period[2].toLowerCase(), now),
      remainder,
    };
  }

  const parsed = en.casual.parse(text, now, { forwardDate: true });
  // Chrono also treats words such as "night" in "night shift" as implied
  // dates. Keep them in the title when a separate explicit date follows.
  const hasExplicitDate = parsed.some((result) => hasDate(result.start));
  const results = parsed.filter((result) => {
    const suffix = text.slice(result.index + result.text.length);
    const titlePart =
      /^(?:morning|afternoon|evening|night)$/i.test(result.text) &&
      !hasDate(result.start) &&
      !timeFrom(result.start) &&
      /^\s+(?!(?:and|or|to|through|until|on|at|from|for)\b)[a-z]+/i.test(
        suffix,
      );
    return !(hasExplicitDate && titlePart);
  });
  if (!results.length) return { remainder: text };
  const first = results[0];
  const second = results[1];
  const between =
    results.length === 2 &&
    !first.end &&
    /\bbetween\s*$/i.test(text.slice(0, first.index)) &&
    /^\s+and\s+$/i.test(
      text.slice(first.index + first.text.length, second.index),
    );
  if (results.length > 1 && !between)
    throw new Error('Please specify one continuous date range.');

  const end = first.end ?? (between ? second.start : undefined);
  const last = between ? second : first;
  const matched = text.slice(first.index, last.index + last.text.length);
  const part = /\b(morning|afternoon|evening)\b/i
    .exec(matched)?.[1]
    .toLowerCase() as DateSelection['part'];
  const time = timeFrom(first.start);
  // An unqualified clock hour from 1 to 12 needs an AM/PM clarification.
  const ambiguousTime = Boolean(
    time &&
    first.start.get('hour')! <= 12 &&
    !first.start.isCertain('meridiem') &&
    !/[:]|\b(?:noon|midnight)\b/i.test(matched),
  );
  const date = hasDate(first.start) ? dateFrom(first.start) : undefined;
  const when: DateSelection = {
    date,
    time: ambiguousTime ? undefined : time,
    offset: first.start.isCertain('timezoneOffset')
      ? (first.start.get('timezoneOffset') ?? undefined)
      : undefined,
    endDate: end && (date || hasDate(end)) ? dateFrom(end) : undefined,
    endTime: end && timeFrom(end),
    endOffset: end?.isCertain('timezoneOffset')
      ? (end.get('timezoneOffset') ?? undefined)
      : undefined,
    part,
    ambiguousTime,
  };
  return {
    when,
    remainder:
      text.slice(0, first.index).replace(/\bbetween\s*$/i, '') +
      text.slice(last.index + last.text.length),
  };
}

export function mergeDate(
  previous: DateSelection | undefined,
  next: DateSelection,
): DateSelection {
  if (!previous) return next;
  if (next.date && next.time) return next;
  return {
    ...previous,
    ...Object.fromEntries(
      Object.entries(next).filter(([, value]) => value !== undefined),
    ),
    ambiguousTime: next.time
      ? false
      : next.ambiguousTime || previous.ambiguousTime,
  };
}

export function instantFor(
  date: string,
  time: string,
  offset?: number,
): string {
  if (offset === undefined) return toInstant(`${date}T${time}`);
  const sign = offset < 0 ? '-' : '+';
  const minutes = Math.abs(offset);
  return new Date(
    `${date}T${time}:00${sign}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`,
  ).toISOString();
}

export function addMinutes(instant: string, minutes: number): string {
  return new Date(Date.parse(instant) + minutes * 60_000).toISOString();
}

export function dateRange(when: DateSelection): TimeSlot {
  if (!when.date || when.ambiguousTime)
    throw new Error('Please specify a date and an unambiguous time.');
  if (when.time) {
    const start = instantFor(when.date, when.time, when.offset);
    const end = when.endTime
      ? instantFor(
          when.endDate ?? when.date,
          when.endTime,
          when.endOffset ?? when.offset,
        )
      : addMinutes(start, 60);
    return { start, end };
  }
  if (when.part) {
    const [start, end] = dayParts[when.part];
    return {
      start: instantFor(when.date, start),
      end: instantFor(when.endDate ?? when.date, end),
    };
  }
  return {
    start: new Date(`${when.date}T00:00:00`).toISOString(),
    end: new Date(
      `${addDays(when.endDate ?? when.date, 1)}T00:00:00`,
    ).toISOString(),
  };
}

export function extractDuration(text: string): {
  duration?: number;
  remainder: string;
} {
  const match =
    /\b(?:for\s+)?(\d+|an?)\s*[- ]?\s*(minutes?|mins?|hours?|hrs?)\b/i.exec(
      text,
    );
  if (!match || /\bin\s*$/i.test(text.slice(0, match.index)))
    return { remainder: text };
  const amount = /^a/i.test(match[1]) ? 1 : Number(match[1]);
  const duration = /^h/i.test(match[2]) ? amount * 60 : amount;
  if (!Number.isSafeInteger(duration) || duration <= 0)
    throw new Error('Specify a positive duration.');
  return {
    duration,
    remainder:
      text.slice(0, match.index) + text.slice(match.index + match[0].length),
  };
}
