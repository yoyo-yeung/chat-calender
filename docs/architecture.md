# DayPilot architecture

DayPilot is a static, browser-only personal calendar. Manual calendar operations are implemented and will also support a future conversational assistant.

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
      components/          Collapsible assistant placeholder
  test/                    Shared component test setup
```

## Layers and data flow

```mermaid
flowchart TD
    UI[Calendar presentation] --> State[Zustand state]
    Chat[Future assistant presentation] --> Model[Browser model worker]
    Model --> Validation[Zod command validation]
    Validation --> State
    State --> Service[Calendar service]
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

## Future assistant

A suitable local model and inference runtime will be evaluated for browser compatibility, download size and hardware requirements. Public model assets may be downloaded and cached. Inference should run in a Web Worker where the chosen runtime supports it, keeping the interface responsive.

The model will propose typed calendar commands. Validate these commands at runtime and pass them through the same calendar service used by the calendar UI. Present ambiguous requests for clarification and consequential changes for user confirmation. Return structured operation results to the conversation. Prompts, event data and model outputs must remain in the browser.

## Static deployment

Vite uses a relative base path (`./`) to support GitHub Pages repository paths and root hosting. The build output in `dist/` contains the application assets. The app currently uses a single page and needs no server routes. If navigation is introduced, use hash-based routing or another approach compatible with static hosting.

Development and test tools run locally under Node.js. The deployed application runs in a browser without a backend or API credentials. No external runtime services are needed.

## Testing

Vitest covers calendar domain operations, validation, persistence, backups, range queries and overlap detection. React Testing Library and jsdom exercise rendering, keyboard navigation and manual event workflows. Real-browser testing remains useful for responsive layout, native dialogs, storage behaviour and future local model execution.
