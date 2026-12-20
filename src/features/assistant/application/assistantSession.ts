import type { CalendarService } from '../../calendar/domain/CalendarService';
import type { SemanticSearchProvider } from '../../semantic/domain/SemanticSearch';
import type {
  AssistantEngine,
  AssistantInput,
} from '../domain/AssistantEngine';
import type { RuleBasedAssistantEngine } from '../domain/RuleBasedAssistantEngine';
import type {
  OpenRouterAssistantEngine,
  OpenRouterConnection,
} from '../openrouter/OpenRouterAssistantEngine';
import type { OpenRouterClient } from '../openrouter/OpenRouterClient';

// Load each conversational engine on its first request. The two modes share
// the same local command session, including the undo history.
export function createAssistantSession(
  calendar: CalendarService,
  onMutation: () => void,
  semantic: SemanticSearchProvider,
  client: OpenRouterClient,
  connection: () => OpenRouterConnection,
) {
  let basic: RuleBasedAssistantEngine | undefined;
  let ai: OpenRouterAssistantEngine | undefined;
  let basicLoading: Promise<RuleBasedAssistantEngine> | undefined;
  let aiLoading: Promise<OpenRouterAssistantEngine> | undefined;
  let generation = 0;

  function loadBasic() {
    return (basicLoading ??= import('../domain/RuleBasedAssistantEngine')
      .then(({ RuleBasedAssistantEngine }) => {
        basic = new RuleBasedAssistantEngine(
          calendar,
          onMutation,
          undefined,
          semantic,
        );
        return basic;
      })
      .catch((error) => {
        basicLoading = undefined;
        throw error;
      }));
  }
  function loadAI() {
    return (aiLoading ??= Promise.all([
      loadBasic(),
      import('../openrouter/OpenRouterAssistantEngine'),
    ])
      .then(([shared, { OpenRouterAssistantEngine }]) => {
        ai = new OpenRouterAssistantEngine(
          shared,
          calendar,
          client,
          connection,
        );
        return ai;
      })
      .catch((error) => {
        aiLoading = undefined;
        throw error;
      }));
  }

  function cancel() {
    generation++;
    (ai ?? basic)?.cancelRequest();
  }

  function wrap(load: () => Promise<AssistantEngine>): AssistantEngine {
    return {
      async handle(input: AssistantInput) {
        const version = generation;
        const engine = await load();
        if (version !== generation)
          return { text: 'Assistant request cancelled.' };
        return engine.handle(input);
      },
      cancelRequest: cancel,
    };
  }

  return {
    basic: wrap(loadBasic),
    ai: wrap(loadAI),
    cancel,
    reset() {
      cancel();
      if (ai) ai.resetConversation();
      else basic?.resetConversation();
    },
  };
}
