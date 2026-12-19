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

// A future asynchronous local model can implement the same conversational interface.
export interface AssistantEngine {
  handle(input: AssistantInput): AssistantReply | Promise<AssistantReply>;
}
