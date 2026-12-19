import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('DayPilot application shell', () => {
  it('renders the calendar and upcoming assistant', () => {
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
    expect(screen.getByText('Coming in a future release')).toBeInTheDocument();
  });

  it('provides keyboard-accessible calendar navigation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.tab();
    expect(
      screen.getByRole('link', { name: 'Skip to calendar' }),
    ).toHaveFocus();

    const nextButton = screen.getByRole('button', { name: /next/i });
    expect(nextButton).toBeEnabled();

    const monthTitle = document.querySelector('.fc-toolbar-title');
    const initialTitle = monthTitle?.textContent;
    expect(initialTitle).toBeTruthy();
    nextButton.focus();
    await user.keyboard('{Enter}');
    expect(monthTitle?.textContent).not.toBe(initialTitle);
  });
});
