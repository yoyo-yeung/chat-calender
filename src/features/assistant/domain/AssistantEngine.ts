import type { CalendarEvent, EventInput } from '../../calendar/domain/event';
import type { TimeSlot } from '../../calendar/domain/CalendarService';

export type AssistantInput =
  | { type: 'text'; text: string }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'select'; id: string }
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
