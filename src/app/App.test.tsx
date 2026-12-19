import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { addDays, localDate } from '../features/calendar/domain/dates';

describe('DayPilot application shell', () => {
  it('renders the calendar and local assistant', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'DayPilot' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Calendar' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: 'DayPilot assistant' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Hi! I can help manage your calendar. Choose a prompt or ask me in your own words.',
      ),
    ).toBeInTheDocument();
  });

  it('provides keyboard-accessible calendar navigation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.tab();
    expect(
      screen.getByRole('link', { name: 'Skip to calendar' }),
    ).toHaveFocus();

    const nextButton = within(
      screen.getByRole('region', { name: 'Calendar' }),
    ).getByRole('button', { name: /next/i });
    expect(nextButton).toBeEnabled();

    const monthTitle = document.querySelector('.fc-toolbar-title');
    const initialTitle = monthTitle?.textContent;
    expect(initialTitle).toBeTruthy();
    nextButton.focus();
    await user.keyboard('{Enter}');
    expect(monthTitle?.textContent).not.toBe(initialTitle);
  });

  it('keeps the month navigator in sync and supports arrow-key date selection', async () => {
    const user = userEvent.setup();
    render(<App />);

    const navigator = screen.getByRole('group', { name: 'Choose a date' });
    const selected = within(navigator).getByRole('button', { pressed: true });
    selected.focus();
    const tomorrow = addDays(localDate(new Date()), 1);
    await user.keyboard('{ArrowRight}');
    expect(
      within(navigator).getByRole('button', { pressed: true }),
    ).toHaveAttribute('data-date', tomorrow);
    expect(screen.getByLabelText('Go to date')).toHaveValue(tomorrow);
  });

  it('collapses and expands the assistant panel', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole('button', { name: 'Collapse assistant' }),
    );
    expect(
      screen.getByRole('button', { name: 'Expand assistant' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByText(
        'Hi! I can help manage your calendar. Choose a prompt or ask me in your own words.',
      ),
    ).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Expand assistant' }));
    expect(
      screen.getByText(
        'Hi! I can help manage your calendar. Choose a prompt or ask me in your own words.',
      ),
    ).toBeVisible();
  });
});
