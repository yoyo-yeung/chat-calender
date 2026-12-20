import { z } from 'zod';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';

export interface FreeModel {
  id: string;
  name: string;
  supportsTools: boolean;
  supportsJson: boolean;
  parameters: string[];
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}

const toolCallSchema = z.object({
  id: z.string().min(1),
  type: z.literal('function'),
  function: z.object({ name: z.string(), arguments: z.string().max(40_000) }),
});
export type ToolCall = z.infer<typeof toolCallSchema>;

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable().optional(),
        message: z.object({
          content: z.string().max(40_000).nullable().optional(),
          tool_calls: z.array(toolCallSchema).nullable().optional(),
        }),
      }),
    )
    .min(1),
});

export type CompletionMessage = z.infer<
  typeof completionSchema
>['choices'][number]['message'];

const catalogSchema = z.object({ data: z.array(z.unknown()) });
const modelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  pricing: z.record(z.string(), z.union([z.string(), z.number()])),
  supported_parameters: z.array(z.string()),
  architecture: z.object({
    input_modalities: z.array(z.string()),
    output_modalities: z.array(z.string()),
  }),
});

export function isFreeModelId(id: string): boolean {
  return id === DEFAULT_OPENROUTER_MODEL || id.endsWith(':free');
}

function zeroPrice(value: string | number | undefined): boolean {
  if (typeof value === 'number') return value === 0;
  return (
    typeof value === 'string' &&
    /^0+(?:\.0+)?(?:e[+-]?\d+)?$/i.test(value.trim())
  );
}

export function parseFreeModels(raw: unknown): FreeModel[] {
  const catalog = catalogSchema.safeParse(raw);
  if (!catalog.success) throw new OpenRouterError('invalid-response');
  const result: FreeModel[] = [];
  for (const item of catalog.data.data) {
    const parsed = modelSchema.safeParse(item);
    if (!parsed.success) continue;
    const model = parsed.data;
    if (
      !isFreeModelId(model.id) ||
      !zeroPrice(model.pricing.prompt) ||
      !zeroPrice(model.pricing.completion) ||
      !Object.values(model.pricing).every(zeroPrice) ||
      !model.architecture.input_modalities.includes('text') ||
      !model.architecture.output_modalities.includes('text')
    )
      continue;
    result.push({
      id: model.id,
      name: model.name,
      supportsTools: model.supported_parameters.includes('tools'),
      supportsJson: model.supported_parameters.includes('response_format'),
      parameters: model.supported_parameters,
    });
  }
  return [...new Map(result.map((model) => [model.id, model])).values()].sort(
    (a, b) =>
      a.id === DEFAULT_OPENROUTER_MODEL
        ? -1
        : b.id === DEFAULT_OPENROUTER_MODEL
          ? 1
          : a.name.localeCompare(b.name),
  );
}

export type OpenRouterErrorCode =
  | 'missing-key'
  | 'authentication'
  | 'rate-limit'
  | 'unavailable'
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'invalid-response';

const errorMessages: Record<OpenRouterErrorCode, string> = {
  'missing-key': 'Add an OpenRouter API key in AI settings.',
  authentication:
    'OpenRouter rejected the API key or account permissions. Check the key in AI settings.',
  'rate-limit':
    'A free-model rate limit was reached. Check your daily allowance in AI settings or try again later.',
  unavailable:
    'The selected free model or compatible provider is unavailable. Choose another verified free model or use Basic mode.',
  network:
    'Could not reach OpenRouter. Check your internet connection and browser network settings.',
  timeout: 'The OpenRouter request timed out.',
  cancelled: 'The OpenRouter request was cancelled.',
  'invalid-response': 'OpenRouter returned an invalid or incomplete response.',
};

export class OpenRouterError extends Error {
  constructor(
    readonly code: OpenRouterErrorCode,
    message = errorMessages[code],
  ) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

const rateLimitSchema = z.object({
  error: z.object({
    metadata: z.object({ limit_source: z.string() }),
  }),
});
const freeAllowanceSchema = z.object({
  used: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
});

export type FreeRequestAllowance = z.infer<typeof freeAllowanceSchema>;

async function statusError(response: Response): Promise<OpenRouterError> {
  const { status } = response;
  if (status === 401 || status === 403)
    return new OpenRouterError('authentication');
  if (status === 429) {
    // Only inspect the documented source identifier. Never display raw provider text.
    const body: unknown = await response.json().catch(() => undefined);
    const parsed = rateLimitSchema.safeParse(body);
    const source = parsed.success
      ? parsed.data.error.metadata.limit_source
      : undefined;
    if (source === 'upstream_provider_shared_pool')
      return new OpenRouterError(
        'rate-limit',
        'The free model provider is temporarily overloaded. Try Free Models Router or another verified free model.',
      );
    if (source === 'openrouter_free_tier_per_minute')
      return new OpenRouterError(
        'rate-limit',
        'Your OpenRouter account reached its shared free-model per-minute limit. Wait a minute before trying again.',
      );
    return new OpenRouterError('rate-limit');
  }
  return new OpenRouterError('unavailable');
}

export class OpenRouterClient {
  constructor(
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    private readonly timeoutMs = 45_000,
  ) {}

  // Inspect only allowlisted rate-limit metadata and never expose raw exceptions.
  private async request(
    path: string,
    init: RequestInit,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    try {
      if (controller.signal.aborted) throw new OpenRouterError('cancelled');
      const response = await this.fetcher(OPENROUTER_BASE_URL + path, {
        ...init,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });
      if (controller.signal.aborted)
        throw new OpenRouterError(timedOut ? 'timeout' : 'cancelled');
      if (!response.ok) {
        const error = await statusError(response);
        if (controller.signal.aborted)
          throw new OpenRouterError(timedOut ? 'timeout' : 'cancelled');
        throw error;
      }
      try {
        const body: unknown = await response.json();
        if (controller.signal.aborted)
          throw new OpenRouterError(timedOut ? 'timeout' : 'cancelled');
        return body;
      } catch (error) {
        if (error instanceof OpenRouterError) throw error;
        if (controller.signal.aborted)
          throw new OpenRouterError(timedOut ? 'timeout' : 'cancelled');
        throw new OpenRouterError('invalid-response');
      }
    } catch (error) {
      if (error instanceof OpenRouterError) throw error;
      if (controller.signal.aborted)
        throw new OpenRouterError(timedOut ? 'timeout' : 'cancelled');
      throw new OpenRouterError('network');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async listFreeModels(signal?: AbortSignal): Promise<FreeModel[]> {
    return parseFreeModels(
      await this.request('/models', { method: 'GET' }, signal),
    );
  }

  async testConnection(
    key: string,
    signal?: AbortSignal,
  ): Promise<FreeRequestAllowance | undefined> {
    if (!key.trim()) throw new OpenRouterError('missing-key');
    const response = await this.request(
      '/key',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + key.trim() },
      },
      signal,
    );
    const parsed = z
      .object({
        data: z.object({ free_model_daily_requests: z.unknown().optional() }),
      })
      .safeParse(response);
    if (!parsed.success) throw new OpenRouterError('invalid-response');
    const allowance = freeAllowanceSchema.safeParse(
      parsed.data.data.free_model_daily_requests,
    );
    return allowance.success ? allowance.data : undefined;
  }

  async complete(options: {
    key: string;
    model: string;
    messages: ChatMessage[];
    tools: ToolDefinition[];
    jsonInstructions: string;
    signal?: AbortSignal;
  }): Promise<CompletionMessage> {
    const {
      key,
      model: id,
      messages,
      tools,
      jsonInstructions,
      signal,
    } = options;
    if (!key.trim()) throw new OpenRouterError('missing-key');
    if (!isFreeModelId(id)) throw new OpenRouterError('unavailable');
    const model = (await this.listFreeModels(signal)).find(
      (candidate) => candidate.id === id,
    );
    if (!model) throw new OpenRouterError('unavailable');

    const supports = (parameter: string) =>
      model.parameters.includes(parameter);
    const requestMessages = model.supportsTools
      ? messages
      : [
          ...messages.slice(0, 1),
          { role: 'system' as const, content: jsonInstructions },
          ...messages.slice(1),
        ];
    const body = {
      model: model.id,
      messages: requestMessages,
      stream: false,
      provider: {
        require_parameters: true,
        max_price: { prompt: 0, completion: 0, request: 0, image: 0 },
      },
      ...(supports('max_tokens') ? { max_tokens: 1500 } : {}),
      ...(supports('parallel_tool_calls') && model.supportsTools
        ? { parallel_tool_calls: false }
        : {}),
      ...(model.supportsTools
        ? { tools, ...(supports('tool_choice') ? { tool_choice: 'auto' } : {}) }
        : model.supportsJson
          ? { response_format: { type: 'json_object' } }
          : {}),
    };
    const result = await this.request(
      '/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      signal,
    );
    const parsed = completionSchema.safeParse(result);
    if (
      !parsed.success ||
      ['length', 'content_filter', 'error'].includes(
        parsed.data.choices[0].finish_reason ?? '',
      )
    ) {
      throw new OpenRouterError('invalid-response');
    }
    const message = parsed.data.choices[0].message;
    // Do not accept tool calls from a model which the verified catalog says cannot use them.
    if (!model.supportsTools && message.tool_calls?.length)
      throw new OpenRouterError('invalid-response');
    return message;
  }
}
