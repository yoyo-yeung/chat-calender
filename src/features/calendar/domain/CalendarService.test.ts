import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarService, eventsOverlap } from './CalendarService';
import { type EventInput, parseCalendarData } from './event';
import {
  LocalStorageEventRepository,
  STORAGE_KEY,
} from '../persistence/LocalStorageEventRepository';

const timed: EventInput = {
  title: 'Planning',
  description: 'Review priorities',
  category: 'work',
  tags: ['team'],
  location: 'Office',
  allDay: false,
  start: '2026-12-19T09:00:00+01:00',
  end: '2026-12-19T10:00:00+01:00',
};

const allDay: EventInput = {
  ...timed,
  title: 'Holiday',
  allDay: true,
  start: '2026-12-19',
  end: '2026-12-21',
};

function service() {
  return new CalendarService(new LocalStorageEventRepository());
}

beforeEach(() => localStorage.clear());

describe('CalendarService', () => {
  it('creates, retrieves, updates and deletes an event through the repository', () => {
    const calendar = service();
    const created = calendar.create(timed);
    expect(created.id).toBeTruthy();
    expect(created.start).toBe('2026-12-19T08:00:00.000Z');
    expect(calendar.get(created.id)).toEqual(created);

    const updated = calendar.update(created.id, { ...timed, title: 'Updated' });
    expect(updated.id).toBe(created.id);
    expect(calendar.list()).toEqual([updated]);
    calendar.delete(created.id);
    expect(calendar.list()).toEqual([]);
    expect(calendar.get(created.id)).toBeUndefined();
  });

  it('persists event details and all-day dates across repository instances', () => {
    const event = service().create(allDay);
    expect(service().list()).toEqual([event]);
    expect(event.start).toBe('2026-12-19');
    expect(event.end).toBe('2026-12-21');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).version).toBe(1);
  });

  it.each([
    { title: '   ' },
    { category: 'unknown' },
    { start: '2026-12-19T09:00:00' },
    { end: '2026-12-19T08:00:00+01:00' },
    { tags: [''] },
    { allDay: true, start: '2026-02-30', end: '2026-03-01' },
  ])('rejects invalid input without changing saved events (%j)', (patch) => {
    const calendar = service();
    const existing = calendar.create(timed);
    expect(() => calendar.create({ ...timed, ...patch })).toThrow();
    expect(() =>
      calendar.update(existing.id, { ...timed, ...patch }),
    ).toThrow();
    expect(calendar.list()).toEqual([existing]);
  });

  it('rejects missing events and duplicate generated IDs', () => {
    const calendar = new CalendarService(
      new LocalStorageEventRepository(),
      () => 'id',
    );
    const existing = calendar.create(timed);
    expect(() => calendar.create(timed)).toThrow(/already exists/);
    expect(() => calendar.update('missing', timed)).toThrow(/no longer exists/);
    expect(() => calendar.delete('missing')).toThrow(/no longer exists/);
    expect(calendar.list()).toEqual([existing]);
  });

  it('searches case-insensitively across details and filters by category', () => {
    const calendar = service();
    const event = calendar.create(timed);
    calendar.create({ ...allDay, category: 'personal', tags: [] });
    expect(calendar.search(' OFFICE ', 'work')).toEqual([event]);
    expect(calendar.search('team')).toEqual([event]);
    expect(calendar.search('office', 'health')).toEqual([]);
  });

  it('queries overlapping date ranges with exclusive ends', () => {
    const calendar = service();
    const event = calendar.create(timed);
    const day = calendar.create(allDay);
    expect(
      calendar.queryRange(
        new Date('2026-12-19T08:30:00Z'),
        new Date('2026-12-19T09:00:00Z'),
      ),
    ).toContainEqual(event);
    expect(
      calendar.queryRange(
        new Date('2026-12-19T09:00:00Z'),
        new Date('2026-12-19T10:00:00Z'),
      ),
    ).not.toContainEqual(event);
    expect(
      calendar.queryRange(
        new Date('2026-12-20T12:00:00'),
        new Date('2026-12-20T13:00:00'),
      ),
    ).toContainEqual(day);
    expect(
      calendar.queryRange(
        new Date('2026-12-21T00:00:00'),
        new Date('2026-12-21T01:00:00'),
      ),
    ).not.toContainEqual(day);
    expect(() =>
      calendar.queryRange(new Date('invalid'), new Date()),
    ).toThrow();
  });

  it('detects overlap across timed and all-day events, excluding touching endpoints and self', () => {
    const calendar = service();
    const event = calendar.create(timed);
    const overlapping = calendar.create({
      ...timed,
      start: '2026-12-19T08:30:00Z',
      end: '2026-12-19T09:30:00Z',
    });
    const adjacent = calendar.create({
      ...timed,
      start: '2026-12-19T09:00:00Z',
      end: '2026-12-19T10:00:00Z',
    });
    const day = calendar.create(allDay);
    const localTime = calendar.create({
      ...timed,
      start: new Date('2026-12-20T12:00:00').toISOString(),
      end: new Date('2026-12-20T13:00:00').toISOString(),
    });
    expect(eventsOverlap(event, adjacent)).toBe(false);
    expect(calendar.findOverlaps(event)).toContainEqual(overlapping);
    expect(calendar.findOverlaps(event)).not.toContainEqual(event);
    expect(eventsOverlap(day, localTime)).toBe(true);
  });

  it('round-trips JSON backups and merges events', () => {
    const first = service().create(timed);
    const second = service().create(allDay);
    const json = service().exportJson();
    expect(parseCalendarData(json)).toEqual([first, second]);
    localStorage.clear();
    const existing = service().create({ ...timed, title: 'Existing' });
    expect(service().importJson(json)).toBe(2);
    expect(service().list()).toEqual([existing, first, second]);
  });

  it('rejects invalid imports and duplicate IDs atomically', () => {
    const calendar = service();
    const event = calendar.create(timed);
    const raw = localStorage.getItem(STORAGE_KEY);
    const duplicate = JSON.stringify({ version: 1, events: [event, event] });
    for (const json of [
      'invalid',
      '{}',
      duplicate,
      calendar.exportJson(),
      JSON.stringify({ version: 1, events: [{ ...event, title: '' }] }),
    ]) {
      expect(() => calendar.importJson(json)).toThrow();
      expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });
});

describe('LocalStorageEventRepository', () => {
  it.each([
    'invalid JSON',
    '{"version":2,"events":[]}',
    '{"version":1,"events":[{}]}',
  ])('preserves malformed stored data (%s)', (raw) => {
    localStorage.setItem(STORAGE_KEY, raw);
    const repository = new LocalStorageEventRepository();
    expect(() => repository.load()).toThrow(/invalid/);
    expect(() => repository.save([])).toThrow(/invalid/);
    expect(() => service().create(timed)).toThrow(/invalid/);
    expect(repository.readRaw()).toBe(raw);
  });

  it('preserves existing data when writing fails', () => {
    const calendar = service();
    const existing = calendar.create(timed);
    const original = localStorage.getItem(STORAGE_KEY);
    const write = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      });
    try {
      expect(() =>
        calendar.update(existing.id, { ...timed, title: 'Changed' }),
      ).toThrow(/could not be saved/);
      expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    } finally {
      write.mockRestore();
    }
  });

  it('reports unavailable storage', () => {
    const repository = new LocalStorageEventRepository(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    expect(() => repository.load()).toThrow(/could not be read/);
  });
});

describe('calendar integrity regression cases', () => {
  it('prevents stale manual updates and deletions across repository instances', () => {
    const first = service();
    const original = first.create(timed);
    const updated = service().update(original.id, {
      ...timed,
      title: 'Changed elsewhere',
    });
    expect(() => first.update(original.id, timed, original)).toThrow(
      /changed while/,
    );
    expect(() => first.delete(original.id, original)).toThrow(/changed while/);
    expect(first.get(original.id)).toEqual(updated);
    first.delete(updated.id, updated);
    expect(first.list()).toEqual([]);
  });

  it('filters keyword, category and midnight-spanning range in one snapshot', () => {
    const calendar = service();
    const event = calendar.create({
      ...timed,
      start: '2026-12-19T23:00:00Z',
      end: '2026-12-20T01:00:00Z',
    });
    calendar.create({ ...timed, title: 'Unrelated' });
    expect(
      calendar.search('planning', 'work', {
        start: new Date('2026-12-20T00:00:00Z'),
        end: new Date('2026-12-20T01:00:00Z'),
      }),
    ).toEqual([event]);
    expect(
      calendar.search('', 'all', {
        start: new Date('2026-12-20T01:00:00Z'),
        end: new Date('2026-12-20T02:00:00Z'),
      }),
    ).toEqual([]);
  });

  it('retains malformed duplicate-ID storage and blocks writes', () => {
    const event = service().create(timed);
    const raw = JSON.stringify({ version: 1, events: [event, event] });
    localStorage.setItem(STORAGE_KEY, raw);
    expect(() => service().list()).toThrow(/Duplicate event IDs/);
    expect(() => service().delete(event.id)).toThrow();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it('clips overnight busy intervals to the requested free-slot window', () => {
    const calendar = service();
    calendar.create({
      ...timed,
      start: '2026-12-19T23:00:00Z',
      end: '2026-12-20T01:00:00Z',
    });
    expect(
      calendar.findFreeSlots(
        new Date('2026-12-20T00:00:00Z'),
        new Date('2026-12-20T02:00:00Z'),
        30,
      ),
    ).toEqual([
      { start: '2026-12-20T01:00:00.000Z', end: '2026-12-20T02:00:00.000Z' },
    ]);
  });
});
