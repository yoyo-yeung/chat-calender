import { z } from 'zod';

export const categories = {
  personal: { label: 'Personal', color: '#18796b' },
  work: { label: 'Work', color: '#315bb5' },
  health: { label: 'Health', color: '#a23d76' },
  study: { label: 'Study', color: '#7450a6' },
  other: { label: 'Other', color: '#956016' },
} as const;

export const categorySchema = z.enum([
  'personal',
  'work',
  'health',
  'study',
  'other',
]);
export type Category = z.infer<typeof categorySchema>;

const commonFields = {
  title: z.string().trim().min(1, 'Enter an event title.'),
  description: z.string(),
  category: categorySchema,
  tags: z.array(z.string().trim().min(1)),
  location: z.string().optional(),
};

const dateTime = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString());
const timedFields = {
  allDay: z.literal(false),
  start: dateTime,
  end: dateTime,
};
const allDayFields = {
  allDay: z.literal(true),
  start: z.iso.date(),
  end: z.iso.date(),
};

function validRange(event: { start: string; end: string }) {
  return event.start < event.end;
}

const rangeError = { message: 'End must be after start.', path: ['end'] };

export const eventInputSchema = z
  .discriminatedUnion('allDay', [
    z.strictObject({ ...commonFields, ...timedFields }),
    z.strictObject({ ...commonFields, ...allDayFields }),
  ])
  .refine(validRange, rangeError);

export const calendarEventSchema = z
  .discriminatedUnion('allDay', [
    z.strictObject({
      id: z.string().trim().min(1),
      ...commonFields,
      ...timedFields,
    }),
    z.strictObject({
      id: z.string().trim().min(1),
      ...commonFields,
      ...allDayFields,
    }),
  ])
  .refine(validRange, rangeError);

export type CalendarEvent = z.infer<typeof calendarEventSchema>;
export type EventInput = z.infer<typeof eventInputSchema>;

export function sameEventSchedule(
  first: EventInput,
  second: EventInput,
): boolean {
  return (
    first.title.trim().toLocaleLowerCase() ===
      second.title.trim().toLocaleLowerCase() &&
    first.allDay === second.allDay &&
    first.start === second.start &&
    first.end === second.end
  );
}

export function sameCalendarEvent(
  first: CalendarEvent | undefined,
  second: CalendarEvent | undefined,
): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

export const calendarDataSchema = z
  .strictObject({
    version: z.literal(1),
    events: z.array(calendarEventSchema),
  })
  .refine(
    ({ events }) =>
      new Set(events.map((event) => event.id)).size === events.length,
    { message: 'Duplicate event IDs.', path: ['events'] },
  );

export function parseCalendarData(json: string): CalendarEvent[] {
  return calendarDataSchema.parse(JSON.parse(json)).events;
}

export function serializeCalendarData(events: CalendarEvent[]): string {
  return JSON.stringify(
    calendarDataSchema.parse({ version: 1, events }),
    null,
    2,
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}
