import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App';
import { LocalStorageEventRepository } from '../../calendar/persistence/LocalStorageEventRepository';
import { evaluationEvents } from '../domain/evaluationDataset';
import { EMBEDDING_DIMENSIONS } from '../domain/model';
import { IndexedDbEmbeddingCache } from '../persistence/EmbeddingCache';
import { WorkerEmbedder } from '../worker/WorkerEmbedder';

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  await new IndexedDbEmbeddingCache().clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('semantic calendar search', () => {
  it('uses local semantic results in the sidebar, chat and category filter with mocked inference', async () => {
    new LocalStorageEventRepository().save(evaluationEvents);
    vi.spyOn(WorkerEmbedder.prototype, 'embed').mockImplementation(
      async (texts) =>
        texts.map((text) => {
          const related =
            text === 'career development' ||
            /^(Technical interview|Coding practice|Developer networking meetup|Update CV)/.test(
              text,
            );
          return [
            related ? 1 : 0,
            related ? 0 : 1,
            ...Array<number>(EMBEDDING_DIMENSIONS - 2).fill(0),
          ];
        }),
    );
    const user = userEvent.setup();
    render(<App />);
    const sidebar = screen.getByRole('complementary', {
      name: 'Calendar controls',
    });
    const assistant = screen.getByRole('complementary', {
      name: 'DayPilot assistant',
    });
    await user.type(
      within(sidebar).getByLabelText('Search'),
      'career development',
    );
    expect(
      within(sidebar).queryByRole('button', { name: /Technical interview/ }),
    ).not.toBeInTheDocument();
    await user.click(
      within(sidebar).getByRole('button', { name: 'Search by meaning' }),
    );
    expect(
      await within(sidebar).findByRole('button', {
        name: /Technical interview/,
      }),
    ).toBeInTheDocument();
    expect(
      await within(sidebar).findByRole('button', { name: /Coding practice/ }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('button', { name: /Strength training/ }),
    ).not.toBeInTheDocument();
    await user.click(within(sidebar).getByRole('radio', { name: 'Work' }));
    expect(
      await within(sidebar).findByRole('button', { name: /Update CV/ }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('button', { name: /Coding practice/ }),
    ).not.toBeInTheDocument();
    await user.click(
      within(assistant).getByRole('button', {
        name: 'Find events related to career development',
      }),
    );
    expect(
      await within(assistant).findByRole('button', {
        name: 'Select Technical interview',
      }),
    ).toBeInTheDocument();
    await user.click(within(sidebar).getByText('Semantic model settings'));
    await user.click(
      within(sidebar).getByRole('checkbox', { name: 'Enable semantic search' }),
    );
    expect(
      within(sidebar).queryByRole('button', { name: /Technical interview/ }),
    ).not.toBeInTheDocument();
  });
});
