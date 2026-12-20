import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../../app/App';
import { LocalStorageEventRepository } from '../../../calendar/persistence/LocalStorageEventRepository';
import { DEFAULT_OPENROUTER_MODEL } from '../OpenRouterClient';

beforeEach(() => {
  localStorage.clear();
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  }
});
afterEach(() => vi.unstubAllGlobals());

describe('optional OpenRouter settings and calendar workflow', () => {
  it('connects a temporary mock credential, uses a selected free model, confirms locally and removes the credential', async () => {
    const temporaryCredential = crypto.randomUUID();
    const models = [
      {
        id: DEFAULT_OPENROUTER_MODEL,
        name: 'Free Models Router',
        pricing: { prompt: '0', completion: '0' },
        supported_parameters: ['tools'],
        architecture: {
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
      },
      {
        id: 'example/json:free',
        name: 'Example JSON',
        pricing: { prompt: '0', completion: '0' },
        supported_parameters: ['response_format'],
        architecture: {
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
      },
      {
        id: 'example/paid',
        name: 'Paid model',
        pricing: { prompt: '1', completion: '1' },
        supported_parameters: ['tools'],
        architecture: {
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
      },
    ];
    const requestBodies: Record<string, unknown>[] = [];
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      const path = String(url);
      if (path.endsWith('/models'))
        return new Response(JSON.stringify({ data: models }));
      if (path.endsWith('/key'))
        return new Response(
          JSON.stringify({
            data: {
              free_model_daily_requests: {
                used: 1,
                limit: 1000,
                remaining: 999,
              },
            },
          }),
        );
      if (path.endsWith('/chat/completions')) {
        requestBodies.push(JSON.parse(String(init?.body)));
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    kind: 'command',
                    command: {
                      name: 'create_event',
                      args: {
                        event: {
                          title: 'Portfolio review',
                          description: '',
                          tags: [],
                          category: 'work',
                          allDay: true,
                          start: '2026-12-20',
                          end: '2026-12-21',
                        },
                      },
                    },
                  }),
                },
              },
            ],
          }),
        );
      }
      throw new Error('Unexpected test request');
    });
    vi.stubGlobal('fetch', fetcher);
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'AI settings' }));
    const settings = screen.getByRole('dialog', {
      name: 'AI assistant settings',
    });
    await within(settings).findByRole('option', { name: /Example JSON/ });
    expect(
      within(settings).queryByRole('option', { name: /Paid model/ }),
    ).not.toBeInTheDocument();

    await user.type(
      within(settings).getByLabelText('OpenRouter API key'),
      temporaryCredential,
    );
    await user.click(
      within(settings).getByRole('button', { name: 'Save key' }),
    );
    expect(within(settings).getByLabelText('OpenRouter API key')).toHaveValue(
      '',
    );
    await user.click(
      within(settings).getByRole('button', { name: 'Test connection' }),
    );
    expect(
      await within(settings).findByText(
        /999 of 1,000 free requests remaining today/,
      ),
    ).toBeInTheDocument();
    await user.selectOptions(
      within(settings).getByLabelText('Free model'),
      'example/json:free',
    );
    await user.click(
      within(settings).getByRole('button', { name: 'Enable AI mode' }),
    );
    const assistant = screen.getByRole('complementary', {
      name: 'DayPilot assistant',
    });
    expect(within(assistant).getByText('OpenRouter · AI')).toBeInTheDocument();

    await user.type(
      within(assistant).getByRole('textbox', { name: 'Message DayPilot' }),
      'Add a portfolio review{Enter}',
    );
    const preview = await within(assistant).findByRole('button', {
      name: 'Confirm',
    });
    const repository = new LocalStorageEventRepository();
    expect(repository.load()).toHaveLength(0);
    expect(requestBodies).toHaveLength(1);
    expect(requestBodies[0]).toMatchObject({ model: 'example/json:free' });
    expect(JSON.stringify(requestBodies)).not.toContain(temporaryCredential);
    await user.click(preview);
    expect(
      await within(assistant).findByText('Created “Portfolio review”.'),
    ).toBeInTheDocument();
    expect(repository.load()).toHaveLength(1);
    expect(requestBodies).toHaveLength(1);
    expect(JSON.stringify(localStorage)).not.toContain(temporaryCredential);

    await user.click(screen.getByRole('button', { name: 'AI settings' }));
    const reopened = screen.getByRole('dialog', {
      name: 'AI assistant settings',
    });
    await user.click(
      within(reopened).getByRole('button', { name: 'Remove API key' }),
    );
    expect(within(reopened).getByText(/Key removed/)).toBeInTheDocument();
    await user.click(
      within(reopened).getByRole('button', { name: 'Close AI settings' }),
    );
    expect(screen.getByText('Local · Basic')).toBeInTheDocument();
    unmount();
    render(<App />);
    expect(screen.getByText('Local · Basic')).toBeInTheDocument();
    expect(repository.load()).toHaveLength(1);
  }, 15_000);
  it('confirms one of several proposed tag updates directly from its card', async () => {
    const temporaryCredential = crypto.randomUUID();
    const repository = new LocalStorageEventRepository();
    const first = {
      id: 'event-interview',
      title: 'Technical interview',
      description: '',
      tags: ['career'],
      category: 'work' as const,
      allDay: false as const,
      start: '2026-12-20T10:00:00.000Z',
      end: '2026-12-20T11:00:00.000Z',
    };
    const second = {
      ...first,
      id: 'event-review',
      title: 'Portfolio review',
      tags: ['portfolio'],
      start: '2026-12-20T14:00:00.000Z',
      end: '2026-12-20T15:00:00.000Z',
    };
    repository.save([first, second]);
    const completionRequests = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url) => {
        if (String(url).endsWith('/models'))
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: DEFAULT_OPENROUTER_MODEL,
                  name: 'Free Models Router',
                  pricing: { prompt: '0', completion: '0' },
                  supported_parameters: ['tools'],
                  architecture: {
                    input_modalities: ['text'],
                    output_modalities: ['text'],
                  },
                },
              ],
            }),
          );
        if (String(url).endsWith('/chat/completions')) {
          completionRequests();
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    tool_calls: [
                      {
                        id: 'test-call',
                        type: 'function',
                        function: {
                          name: 'get_events',
                          arguments: JSON.stringify({
                            start: '2026-12-20T00:00:00Z',
                            end: '2026-12-21T00:00:00Z',
                            lookup: true,
                            update: { addTags: ['follow-up'] },
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
        }
        throw new Error('Unexpected request');
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'AI settings' }));
    const settings = screen.getByRole('dialog', {
      name: 'AI assistant settings',
    });
    await within(settings).findByRole('option', { name: /Free Models Router/ });
    await user.type(
      within(settings).getByLabelText('OpenRouter API key'),
      temporaryCredential,
    );
    await user.click(
      within(settings).getByRole('button', { name: 'Save key' }),
    );
    await user.click(
      within(settings).getByRole('button', { name: 'Enable AI mode' }),
    );
    const assistant = screen.getByRole('complementary', {
      name: 'DayPilot assistant',
    });
    await user.type(
      within(assistant).getByRole('textbox', { name: 'Message DayPilot' }),
      "Add the tag follow-up to tomorrow's event{Enter}",
    );
    const confirm = await within(assistant).findByRole('button', {
      name: /Confirm update to Portfolio review/,
    });
    expect(
      within(assistant).getByRole('button', {
        name: /Confirm update to Technical interview/,
      }),
    ).toBeInTheDocument();
    expect(repository.load()).toEqual([first, second]);
    await user.click(confirm);
    expect(
      await within(assistant).findByText('Updated “Portfolio review”.'),
    ).toBeInTheDocument();
    expect(repository.load()).toEqual([
      first,
      { ...second, tags: ['portfolio', 'follow-up'] },
    ]);
    expect(completionRequests).toHaveBeenCalledOnce();
  }, 15000);
});
