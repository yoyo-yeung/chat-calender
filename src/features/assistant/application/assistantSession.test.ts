import { describe, it, expect, vi } from 'vitest';
import { CalendarService } from '../../calendar/domain/CalendarService';
import type { CalendarEvent } from '../../calendar/domain/event';
import { OpenRouterClient } from '../openrouter/OpenRouterClient';
import { createAssistantSession } from './assistantSession';

function fixture() {
  let events: CalendarEvent[] = [];
  const calendar = new CalendarService({
    load: () => structuredClone(events),
    save: (next) => {
      events = structuredClone(next);
    },
  });
  const fetcher = vi.fn<typeof fetch>();
  const session = createAssistantSession(
    calendar,
    () => {},
    {
      search: async () => ({ events: [], mode: 'keyword' }),
    },
    new OpenRouterClient(fetcher),
    () => ({ key: '', model: 'openrouter/free' }),
  );
  return { session, calendar, fetcher };
}

describe('lazy assistant session', () => {
  it('shares undo history across modes without contacting OpenRouter for local controls', async () => {
    const { session, calendar, fetcher } = fixture();
    const preview = await session.basic.handle({
      type: 'text',
      text: 'Add lunch on 2026-12-20 at 12 pm',
    });
    expect(preview.preview?.action).toBe('create');
    await session.basic.handle({ type: 'confirm' });
    expect(calendar.list()).toHaveLength(1);
    session.reset();
    await session.ai.handle({ type: 'undo' });
    expect(calendar.list()).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('cancels a request during the lazy loading boundary', async () => {
    const { session, calendar } = fixture();
    const request = session.basic.handle({
      type: 'text',
      text: 'Add lunch on 2026-12-20 at 12 pm',
    });
    session.reset();
    expect((await request).text).toContain('cancelled');
    await session.basic.handle({ type: 'confirm' });
    expect(calendar.list()).toEqual([]);
  });
});
