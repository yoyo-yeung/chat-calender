import type { CalendarEvent, EventInput } from '../../calendar/domain/event';
import type { TimeSlot } from '../../calendar/domain/CalendarService';

export type AssistantInput =
  | { type: 'text'; text: string }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'select'; id: string }
  | { type: 'confirm-update'; id: string }
  | { type: 'undo' };

export interface MutationPreview {
  action: 'create' | 'update' | 'delete';
  event: EventInput;
  previous?: CalendarEvent;
  conflicts: CalendarEvent[];
}

export interface AssistantReply {
  text: string;
  events?: CalendarEvent[];
  choices?: CalendarEvent[];
  updateChoices?: { id: string; preview: MutationPreview }[];
  slots?: TimeSlot[];
  preview?: MutationPreview;
  canUndo?: boolean;
  canCancel?: boolean;
}

// Engines share a conversational interface; asynchronous implementations may support cancellation.
export interface AssistantEngine {
  handle(input: AssistantInput): AssistantReply | Promise<AssistantReply>;
  cancelRequest?(): void;
}

// A planner depends only on the shared local command/confirmation lifecycle.
export interface CalendarCommandSession {
  readonly hasPendingRequest: boolean;
  handle(
    input: Exclude<AssistantInput, { type: 'text' }>,
  ): AssistantReply | Promise<AssistantReply>;
  proposeCommand(
    input: unknown,
    summary?: boolean,
  ): AssistantReply | Promise<AssistantReply>;
  previewCommand(input: unknown): MutationPreview;
  pendingPreview(): AssistantReply;
  resetConversation(): void;
  cancelRequest?(): void;
}

export function assistantControl(
  text: string,
): 'confirm' | 'cancel' | 'undo' | undefined {
  const control = text
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '');
  if (/^(?:yes|confirm|yes,? please|confirm deletion)$/.test(control))
    return 'confirm';
  if (/^(?:no|cancel|never mind|nevermind|cancel action)$/.test(control))
    return 'cancel';
  if (/^undo(?: last (?:action|change))?$/.test(control)) return 'undo';
  return undefined;
}
