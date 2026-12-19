import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/App';

beforeEach(() => {
  localStorage.clear();
  // jsdom has no native modal lifecycle.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  }
});

describe('manual calendar workflow', () => {
  it('creates, edits, filters and deletes a persisted event', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    const editor = screen.getByRole('dialog', { name: 'New event' });
    await user.type(within(editor).getByLabelText('Title'), 'Project review');
    await user.selectOptions(within(editor).getByLabelText('Category'), 'work');
    await user.type(
      within(editor).getByLabelText('Tags (comma separated)'),
      'team, planning',
    );
    await user.click(
      within(editor).getByRole('button', { name: 'Save event' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();
    render(<App />);
    const sidebar = screen.getByRole('complementary', {
      name: 'Calendar controls',
    });
    await user.click(
      within(sidebar).getByRole('button', { name: /Project review/ }),
    );
    const edit = screen.getByRole('dialog', { name: 'Edit event' });
    await user.clear(within(edit).getByLabelText('Title'));
    await user.type(within(edit).getByLabelText('Title'), 'Design review');
    await user.click(within(edit).getByRole('button', { name: 'Save event' }));
    await user.type(within(sidebar).getByLabelText('Search'), 'unknown');
    expect(
      within(sidebar).queryByRole('button', { name: /Design review/ }),
    ).not.toBeInTheDocument();
    await user.clear(within(sidebar).getByLabelText('Search'));
    await user.click(
      within(sidebar).getByRole('button', { name: /Design review/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Delete event' }));
    await user.click(screen.getByRole('button', { name: 'Confirm deletion' }));
    expect(screen.getByText('Your calendar is empty')).toBeInTheDocument();
  });
});
