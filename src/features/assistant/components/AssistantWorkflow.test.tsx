import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App';
import { LocalStorageEventRepository } from '../../calendar/persistence/LocalStorageEventRepository';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('assistant and calendar integration', () => {
  it('previews a create, confirms it, selects a search result, deletes and undoes it', async () => {
    const user = userEvent.setup();
    render(<App />);
    const assistant = screen.getByRole('complementary', {
      name: 'DayPilot assistant',
    });
    const sidebar = screen.getByRole('complementary', {
      name: 'Calendar controls',
    });
    const calendar = screen.getByRole('region', { name: 'Calendar' });
    const repository = new LocalStorageEventRepository();
    const input = within(assistant).getByRole('textbox', {
      name: 'Message DayPilot',
    });

    await user.click(
      within(assistant).getByRole('button', {
        name: 'Add lunch tomorrow at 12 pm',
      }),
    );
    const confirm = await within(assistant).findByRole('button', {
      name: 'Confirm',
    });
    expect(repository.load()).toEqual([]);
    expect(
      within(sidebar).queryByRole('button', { name: /lunch/i }),
    ).not.toBeInTheDocument();
    await user.click(confirm);
    expect(
      await within(sidebar).findByRole('button', { name: /lunch/i }),
    ).toBeInTheDocument();
    expect(within(calendar).getByText('lunch')).toBeInTheDocument();
    const saved = repository.load()[0];
    expect(saved.start).toBe('2026-12-20T12:00:00.000Z');

    await user.type(input, 'Find lunch events{Enter}');
    await user.click(
      await within(assistant).findByRole('button', { name: 'Select lunch' }),
    );
    expect(
      await within(assistant).findByText(/Selected “lunch”/),
    ).toBeInTheDocument();
    await user.type(input, 'Delete it{Enter}');
    const deletion = await within(assistant).findByRole('button', {
      name: 'Confirm deletion',
    });
    expect(repository.load()).toEqual([saved]);
    await user.click(deletion);
    expect(
      await within(calendar).findByText('Your calendar is empty'),
    ).toBeInTheDocument();
    expect(repository.load()).toEqual([]);

    await user.click(
      await within(assistant).findByRole('button', {
        name: 'Undo last change',
      }),
    );
    expect(
      await within(sidebar).findByRole('button', { name: /lunch/i }),
    ).toBeInTheDocument();
    expect(repository.load()).toEqual([saved]);
  });
});
