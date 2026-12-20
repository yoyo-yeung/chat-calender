import { describe, expect, it } from 'vitest';
import { CalendarService } from '../../calendar/domain/CalendarService';
import type { EventRepository } from '../../calendar/domain/EventRepository';
import type { CalendarEvent, EventInput } from '../../calendar/domain/event';
import { commandSchema, executeCommand } from './commands';
import { dateRange, extractDate } from './dates';
import { classifyIntent, parseDraft } from './intent';
import { RuleBasedAssistantEngine } from './RuleBasedAssistantEngine';
import type { AssistantInput } from './AssistantEngine';

const now = new Date('2026-12-19T09:00:00Z');

function fixture() {
  let events: CalendarEvent[] = [];
  let nextId = 0;
  const repository: EventRepository = {
    load: () => structuredClone(events),
    save: (next) => {
      events = structuredClone(next);
    },
  };
  const calendar = new CalendarService(repository, () => String(++nextId));
  let changes = 0;
  const engine = new RuleBasedAssistantEngine(
    calendar,
    () => {
      changes++;
    },
    () => new Date(now),
  );
  const syncEngine = {
    handle(input: AssistantInput) {
      const response = engine.handle(input);
      if (response instanceof Promise)
        throw new Error('Unexpected async response.');
      return response;
    },
  };
  const send = (text: string) => syncEngine.handle({ type: 'text', text });
  const seed = (
    title: string,
    start = '2026-12-20T12:00:00Z',
    end = '2026-12-20T13:00:00Z',
    extra: Partial<EventInput> = {},
  ) =>
    calendar.create({
      title,
      start,
      end,
      allDay: false,
      description: '',
      tags: [],
      category: 'personal',
      ...extra,
    });
  return { calendar, engine: syncEngine, send, seed, changes: () => changes };
}

describe('intent classification and date extraction', () => {
  it.each([
    ['Add lunch tomorrow at 12 pm.', 'create'],
    ['Schedule a meeting with Alex next Monday at 10 am.', 'create'],
    ['Move my dentist appointment to Friday.', 'update'],
    ['Delete my gym session tomorrow.', 'delete'],
    ['What events do I have next week?', 'retrieve'],
    ['Find all my interview events.', 'search'],
    ['Summarise my events tomorrow', 'summary'],
    ['Detect scheduling conflicts tomorrow', 'conflicts'],
    ['When am I free tomorrow afternoon?', 'free'],
    ['Tell me a joke', 'unsupported'],
    ['What is the weather tomorrow?', 'unsupported'],
    ['Show me a picture', 'unsupported'],
    ["Don't delete lunch", 'unsupported'],
    ['Add lunch and delete dinner', 'unsupported'],
  ])('classifies %s', (text, intent) => {
    expect(classifyIntent(text)).toBe(intent);
  });

  it('uses a fixed local reference date and UTC timezone in tests', () => {
    expect(new Date('2026-12-19T09:00:00Z').getTimezoneOffset()).toBe(0);
    const lunch = parseDraft('Add lunch tomorrow at 12 pm.', now);
    expect(lunch).toMatchObject({
      intent: 'create',
      title: 'lunch',
      when: { date: '2026-12-20', time: '12:00' },
    });
    const meeting = parseDraft(
      'Schedule a meeting with Alex next Monday at 10 am.',
      now,
    );
    expect(meeting).toMatchObject({
      title: 'meeting with Alex',
      when: { date: '2026-12-21', time: '10:00' },
    });
    expect(dateRange(extractDate('next week', now).when!)).toEqual({
      start: '2026-12-21T00:00:00.000Z',
      end: '2026-12-28T00:00:00.000Z',
    });
    expect(dateRange(extractDate('tomorrow afternoon', now).when!)).toEqual({
      start: '2026-12-20T12:00:00.000Z',
      end: '2026-12-20T17:00:00.000Z',
    });
    expect(
      dateRange(extractDate('between Monday and Friday', now).when!),
    ).toEqual({
      start: '2026-12-21T00:00:00.000Z',
      end: '2026-12-26T00:00:00.000Z',
    });
  });

  it('extracts explicit ranges and durations and identifies ambiguous times', () => {
    expect(
      parseDraft('Add lunch tomorrow at 12 pm for 30 minutes', now),
    ).toMatchObject({ duration: 30, when: { time: '12:00' } });
    expect(extractDate('tomorrow at 10', now).when).toMatchObject({
      ambiguousTime: true,
      time: undefined,
    });
    expect(extractDate('tomorrow 12 pm to 1 pm', now).when).toMatchObject({
      time: '12:00',
      endTime: '13:00',
    });
    expect(() => parseDraft('Add lunch tomorrow or Friday', now)).toThrow();
  });
});

describe('command validation', () => {
  it('rejects invalid arguments and unknown commands before calling the service', () => {
    const { calendar } = fixture();
    for (const command of [
      { name: 'create_event', args: { event: { title: 'Missing fields' } } },
      { name: 'delete_event', args: { id: '' } },
      {
        name: 'get_events',
        args: { start: '2026-12-20T13:00:00Z', end: '2026-12-20T12:00:00Z' },
      },
      { name: 'search_events', args: { keyword: '', category: 'wrong' } },
      {
        name: 'find_free_slots',
        args: {
          start: '2026-12-20T12:00:00Z',
          end: '2026-12-20T13:00:00Z',
          minimumMinutes: 0,
        },
      },
      { name: 'delete_all', args: {} },
    ]) {
      expect(commandSchema.safeParse(command).success).toBe(false);
      expect(() => executeCommand(calendar, command)).toThrow();
    }
    expect(calendar.list()).toEqual([]);
  });
});

describe('conversation flows', () => {
  it('previews example creates, persists only after confirmation and updates the shared service', () => {
    const { calendar, send, changes } = fixture();
    expect(send('Add lunch tomorrow at 12 pm.').preview?.event).toMatchObject({
      start: '2026-12-20T12:00:00.000Z',
      end: '2026-12-20T13:00:00.000Z',
    });
    expect(calendar.list()).toEqual([]);
    expect(send('yes').text).toMatch(/Created/);
    expect(changes()).toBe(1);
    expect(
      send('Schedule a meeting with Alex next Monday at 10 am.').preview?.event
        .title,
    ).toBe('meeting with Alex');
    send('confirm');
    expect(calendar.list()).toHaveLength(2);
    expect(calendar.list()[1].start).toBe('2026-12-21T10:00:00.000Z');
  });

  it('asks for missing title, date, and time, including ambiguous AM/PM', () => {
    const { calendar, send } = fixture();
    expect(send('Add an event').text).toMatch(/call the event/);
    expect(send('Lunch').text).toMatch(/what date/i);
    expect(send('tomorrow at 10').text).toMatch(/what time/i);
    expect(send('10 am').preview?.event.start).toBe('2026-12-20T10:00:00.000Z');
    expect(calendar.list()).toEqual([]);
    send('cancel');
    expect(send('confirm').text).toMatch(/no action/i);
    expect(calendar.list()).toEqual([]);
  });

  it('combines a time-only request with a date supplied later and supports all-day clarification', () => {
    const { send } = fixture();
    expect(send('Add lunch at 12 pm').text).toMatch(/what date/i);
    expect(send('tomorrow').preview?.event.start).toBe(
      '2026-12-20T12:00:00.000Z',
    );
    send('cancel');
    expect(send('Add holiday tomorrow').text).toMatch(/what time/i);
    expect(send('all day').preview?.event).toMatchObject({
      allDay: true,
      start: '2026-12-20',
      end: '2026-12-21',
    });
  });

  it('moves a matching appointment while preserving duration and previews changes', () => {
    const { calendar, seed, send } = fixture();
    const event = seed(
      'Dentist appointment',
      '2026-12-20T10:00:00Z',
      '2026-12-20T10:30:00Z',
    );
    const preview = send('Move my dentist appointment to Friday.').preview;
    expect(preview?.event).toMatchObject({
      start: '2026-12-25T10:00:00.000Z',
      end: '2026-12-25T10:30:00.000Z',
    });
    expect(calendar.get(event.id)).toEqual(event);
    send('confirm');
    expect(calendar.get(event.id)?.start).toBe('2026-12-25T10:00:00.000Z');
    send('undo');
    expect(calendar.get(event.id)).toEqual(event);
  });

  it('requires clarification and confirmation before deleting a matching event', () => {
    const { calendar, seed, send, engine } = fixture();
    const first = seed('Gym session');
    const second = seed(
      'Gym session',
      '2026-12-20T15:00:00Z',
      '2026-12-20T16:00:00Z',
    );
    seed('Gym session', '2026-12-21T15:00:00Z', '2026-12-21T16:00:00Z');
    expect(send('Delete my gym session tomorrow.').choices).toEqual([
      first,
      second,
    ]);
    expect(send('yes').text).toMatch(/no action/i);
    expect(calendar.list()).toHaveLength(3);
    expect(
      engine.handle({ type: 'select', id: second.id }).preview?.action,
    ).toBe('delete');
    expect(calendar.list()).toHaveLength(3);
    expect(send('yes, delete everything').text).toMatch(/confirm or cancel/i);
    expect(calendar.list()).toHaveLength(3);
    engine.handle({ type: 'confirm' });
    expect(calendar.get(second.id)).toBeUndefined();
    expect(calendar.get(first.id)).toEqual(first);
    engine.handle({ type: 'undo' });
    expect(calendar.get(second.id)).toEqual(second);
  });

  it('asks for the date of a time-only event reference', () => {
    const { seed, send, calendar } = fixture();
    const lunch = seed('Lunch');
    expect(send('Delete lunch at 12 pm').text).toMatch(/what date/i);
    const preview = send('tomorrow').preview;
    expect(preview?.previous?.id).toBe(lunch.id);
    expect(calendar.get(lunch.id)).toEqual(lunch);
  });

  it('treats all-day events as busy and excludes gaps shorter than the requested duration', () => {
    const { seed, send } = fixture();
    seed('Holiday', '2026-12-20', '2026-12-21', { allDay: true });
    expect(send('When am I free tomorrow afternoon?').slots).toEqual([]);
    seed('Appointment', '2026-12-21T12:30:00Z', '2026-12-21T16:30:00Z');
    expect(
      send('Find free slots next Monday afternoon for 60 minutes').slots,
    ).toEqual([]);
  });

  it('returns read results and allows selection for follow-up commands', () => {
    const { seed, send, engine } = fixture();
    const interview = seed(
      'Interview with Alex',
      '2026-12-21T09:00:00Z',
      '2026-12-21T10:00:00Z',
      { category: 'work' },
    );
    seed('Lunch');
    expect(send('What events do I have next week?').events).toEqual([
      interview,
    ]);
    expect(send('Summarise events next week').text).toMatch(/1 Work/);
    expect(send('Find all my interview events.').events).toEqual([interview]);
    expect(send('Find work events').events).toEqual([interview]);
    expect(engine.handle({ type: 'select', id: interview.id }).text).toMatch(
      /Selected/,
    );
    expect(send('Move it to Friday').preview?.event.start).toBe(
      '2026-12-25T09:00:00.000Z',
    );
  });

  it('warns about overlaps in previews and finds conflicts and free slots', () => {
    const { seed, send } = fixture();
    const lunch = seed('Lunch', '2026-12-20T12:00:00Z', '2026-12-20T13:00:00Z');
    const appointment = seed(
      'Appointment',
      '2026-12-20T12:30:00Z',
      '2026-12-20T14:00:00Z',
    );
    expect(send('Add meeting tomorrow at 12 pm').preview?.conflicts).toEqual([
      lunch,
      appointment,
    ]);
    send('cancel');
    expect(send('Check conflicts tomorrow').text).toMatch(
      /Lunch overlaps Appointment/,
    );
    expect(send('When am I free tomorrow afternoon?').slots).toEqual([
      { start: '2026-12-20T14:00:00.000Z', end: '2026-12-20T17:00:00.000Z' },
    ]);
  });

  it('blocks stale confirmation and undo if manual edits changed the event', () => {
    const { seed, send, calendar } = fixture();
    const event = seed('Dentist appointment');
    send('Move dentist appointment to Friday');
    calendar.update(event.id, {
      title: 'Changed',
      start: event.start,
      end: event.end,
      allDay: false,
      category: 'personal',
      description: '',
      tags: [],
    });
    expect(send('confirm').text).toMatch(/changed since the preview/);
    send('Add lunch tomorrow at 12 pm');
    send('confirm');
    const created = calendar.search('lunch')[0];
    calendar.delete(created.id);
    expect(send('undo').text).toMatch(/changed since/);
    expect(calendar.list()).toHaveLength(1);
  });

  it('requires a fresh preview if conflicts appear after the first preview', () => {
    const { seed, send, calendar } = fixture();
    send('Add lunch tomorrow at 12 pm');
    seed('New appointment');
    expect(send('confirm').preview?.conflicts).toHaveLength(1);
    expect(calendar.list()).toHaveLength(1);
    send('confirm');
    expect(calendar.list()).toHaveLength(2);
    send('undo');
    expect(calendar.list()).toHaveLength(1);
  });

  it('reports unsupported, ambiguous and bulk requests without changing data', () => {
    const { send, calendar, seed } = fixture();
    seed('Lunch');
    for (const prompt of [
      'Tell me a joke',
      'Add lunch and delete dinner',
      'Delete all events',
      'Move lunch to Monday or Friday',
      "Don't delete lunch",
    ]) {
      const reply = send(prompt);
      expect(reply.preview).toBeUndefined();
      expect(reply.text.length).toBeGreaterThan(0);
    }
    expect(calendar.list()).toHaveLength(1);
  });
});

describe('conversation safety regressions', () => {
  it('rejects ambiguous numeric dates and accepts ISO dates', () => {
    const { send, calendar } = fixture();
    const reply = send('Add lunch on 03/04/2027 at noon');
    expect(reply.text).toContain('ambiguous');
    expect(reply.preview).toBeUndefined();
    expect(calendar.list()).toEqual([]);
    expect(send('Add lunch on 2027-04-03 at noon').preview?.event.start).toBe(
      '2027-04-03T12:00:00.000Z',
    );
  });

  it('preserves overnight dates and prevents double confirmation', () => {
    const { send, calendar } = fixture();
    const reply = send('Add night shift tomorrow 11 pm to 1 am');
    expect(reply.preview?.event).toMatchObject({
      start: '2026-12-20T23:00:00.000Z',
      end: '2026-12-21T01:00:00.000Z',
    });
    send('confirm');
    expect(send('confirm').text).toContain('no action');
    expect(calendar.list()).toHaveLength(1);
    const duplicate = send('Add night shift tomorrow 11 pm to 1 am');
    expect(duplicate.text).toContain('same title and dates');
    send('cancel');
    expect(calendar.list()).toHaveLength(1);
  });

  it('validates ranges across explicit offsets and rejects unknown command fields', () => {
    expect(
      commandSchema.safeParse({
        name: 'get_events',
        args: {
          start: '2026-12-19T09:00:00+01:00',
          end: '2026-12-19T08:30:00Z',
        },
      }).success,
    ).toBe(true);
    expect(
      commandSchema.safeParse({
        name: 'get_events',
        args: {
          start: '2026-12-19T09:00:00Z',
          end: '2026-12-19T09:30:00+01:00',
        },
      }).success,
    ).toBe(false);
    expect(
      commandSchema.safeParse({
        name: 'delete_event',
        args: { id: 'x', confirmed: true },
      }).success,
    ).toBe(false);
  });
});
