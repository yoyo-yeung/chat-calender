# DayPilot architecture

DayPilot is a static, browser-only personal calendar. Manual calendar operations and the deterministic conversational assistant share a single calendar service.

## Source layout

```text
src/
  main.tsx
  app/                     Application composition and global styles
  features/
    calendar/
      components/          FullCalendar, filters and event editor
      domain/              Event schemas, dates, service and repository contract
      persistence/         Browser localStorage implementation
      state/               Zustand store and service coordination
    assistant/
      components/          Collapsible conversation and result cards
      domain/              Assistant engine, intent rules, dates and command registry
  test/                    Shared component test setup
```

## Layers and data flow

```mermaid
flowchart TD
    UI[Calendar presentation] --> State[Zustand state]
    Chat[Assistant presentation] --> Engine[Rule-based assistant engine]
    Engine --> Validation[Zod command registry]
    Validation --> Service[Calendar service]
    Engine -->|Refresh after mutations| State
    State --> Service
    Service --> Repository[Event repository]
    Repository --> Storage[(Browser localStorage)]
```

- **Presentation** uses React, Tailwind and FullCalendar. UI components render state and translate interactions into calendar commands. FullCalendar is a view adapter.
- **Domain** contains event types, Zod schemas, date rules, create, update, delete, retrieval, search, range queries, overlap detection and JSON backup operations. It is independent of React, Zustand and browser storage.
- **State** uses Zustand for observable calendar state. Actions invoke the shared service, then reload persisted events. Storage events refresh the state when another tab changes calendar data.
- **Persistence** uses an `EventRepository` interface and `LocalStorageEventRepository` implementation. All persisted events live in the versioned JSON envelope under `daypilot.calendar`.

## Calendar model

Event IDs are unique UUIDs generated in the browser. Events include a title, description, category, tags, optional location and either an all-day or timed range. Categories have a fixed set of distinct colours.

Timed inputs require an explicit offset or UTC designator and are normalised to UTC ISO timestamps. The editor converts local times to instants, rejects nonexistent daylight-saving times and preserves unchanged existing instants. New ambiguous local times use the browser's offset selection. All-day events use ISO dates without time zones and remain on the intended calendar dates when the browser time zone changes. End values are exclusive for both kinds of event. Range and overlap queries compare timed instants and all-day boundaries using the browser's local time zone.

## Storage and backups

The repository validates the complete envelope and duplicate IDs before returning data or writing a replacement. Malformed storage and unsupported versions remain intact and block mutations. The UI provides retry and raw-data download actions for recovery. Storage failures are surfaced to callers. Successful mutations write the entire validated calendar in a single localStorage operation.

JSON export uses the same versioned envelope. Imports validate the entire payload, reject duplicate or conflicting IDs, and merge the incoming calendar with existing events in one write. Browser storage can be cleared or evicted, so users can maintain backups through export.

The service reads current persisted events before applying each mutation. Storage events keep other open tabs informed. Truly simultaneous writes in separate tabs are subject to localStorage's lack of multi-document transactions.

## Deterministic assistant

The assistant implements `AssistantEngine`, which accepts text, selection, confirmation, cancellation and undo actions and returns structured replies. The rule-based implementation classifies English requests and extracts dates and times with Chrono Node. It keeps incomplete requests, ambiguous event candidates and pending mutation previews in page memory.

The shared command registry validates arguments through Zod and dispatches operations to the same CalendarService instance used by the Zustand store. The engine performs no direct storage operations. Confirmed mutations refresh the store immediately. Updates and deletion compare the current event against the preview snapshot before executing. Creation and updates recheck overlaps before confirmation, and undo checks for intervening edits before reversing a mutation. Deleted events are restored using the validated import path, preserving their IDs.

Conflict pairs and free-slot calculation live in CalendarService and share its event interval semantics, including all-day boundaries. Conversation content and undo history are held in memory. The assistant uses bundled JavaScript and does not make network requests.

## Future optional model inference

A suitable local model and inference runtime will be evaluated for browser compatibility, download size and hardware requirements. Public model assets may be downloaded and cached. Inference should run in a Web Worker where the chosen runtime supports it, keeping the interface responsive.

A future engine may propose typed calendar commands through the same interface and registry. Validate these commands at runtime and pass them through the same calendar service used by the calendar UI. Present ambiguous requests for clarification and consequential changes for user confirmation. Return structured operation results to the conversation. Prompts, event data and model outputs must remain in the browser.

## Static deployment

Vite uses a relative base path (`./`) to support GitHub Pages repository paths and root hosting. The build output in `dist/` contains the application assets. The app currently uses a single page and needs no server routes. If navigation is introduced, use hash-based routing or another approach compatible with static hosting.

Development and test tools run locally under Node.js. The deployed application runs in a browser without a backend or API credentials. No external runtime services are needed.

## Testing

Vitest covers calendar domain operations, validation, persistence, backups, range queries, overlap detection, assistant intent and date extraction, clarification, confirmation and undo. Assistant tests use an injected reference date and UTC timezone. React Testing Library and jsdom exercise rendering, keyboard navigation and manual event workflows. Real-browser testing remains useful for responsive layout, native dialogs, storage behaviour and future local model execution.
