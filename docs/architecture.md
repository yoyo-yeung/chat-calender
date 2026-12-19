# DayPilot architecture

DayPilot is a static, browser-only personal calendar. The interface will expose the same calendar capabilities through a traditional calendar and a conversational assistant. The first milestone implements the application shell and read-only date navigation.

## Source layout

```text
src/
  main.tsx                 React entry point
  app/                     Application composition and global styles
  features/
    calendar/
      components/          FullCalendar presentation
    assistant/
      components/          Assistant placeholder
  test/                    Shared component test setup
```

As features grow, add `domain/`, `state/` and `persistence/` within the relevant feature, and shared modules only where multiple features require them. The architecture below describes intended boundaries for future implementation.

## Layers and data flow

```mermaid
flowchart TD
    UI[Calendar presentation] --> State[Zustand state]
    Chat[Assistant presentation] --> Model[Browser model worker]
    Model --> Validation[Zod command validation]
    Validation --> State
    State --> Domain[Calendar domain operations]
    State --> Repository[Calendar persistence]
    Repository --> Storage[(Browser IndexedDB)]
```

- **Presentation** uses React, Tailwind and FullCalendar. UI components render domain state and translate user interactions into commands. FullCalendar is a view adapter.
- **Domain** contains plain TypeScript event types, validation, date and time rules, and create, update, delete, search and retrieval operations. It is independent of React and storage implementation.
- **State** uses Zustand for observable application state. Actions coordinate domain operations and persistence, including failures, without embedding business rules in components.
- **Persistence** uses a browser-local repository with IndexedDB as the planned durable store. It validates stored records, versions the schema and handles migration and storage failures. Writes should complete before a success is reported. Browser storage may be cleared or evicted, so a later export and import mechanism is useful.

## Calendar model

Define explicit event identifiers, titles, date/time values and optional descriptions. Settle all-day event semantics, exclusive end dates, time zones and daylight-saving handling before implementing event operations. Keep FullCalendar's event representation at the UI boundary. Parse user input, imports and persisted records with Zod, and enforce business invariants in the domain.

## Future assistant

A suitable local model and inference runtime will be evaluated for browser compatibility, download size and hardware requirements. Public model assets may be downloaded and cached. Inference should run in a Web Worker where the chosen runtime supports it, keeping the interface responsive.

The model will propose typed calendar commands. Validate these commands at runtime and pass them through the same domain operations used by the calendar UI. Present ambiguous requests for clarification and consequential changes for user confirmation. Return structured operation results to the conversation. Prompts, event data and model outputs must remain in the browser.

## Static deployment

Vite uses a relative base path (`./`) to support GitHub Pages repository paths and root hosting. The build output in `dist/` contains the application assets. The app currently uses a single page and needs no server routes. If navigation is introduced, use hash-based routing or another approach compatible with static hosting.

Development and test tools run locally under Node.js. The deployed application runs in a browser without a backend or API credentials. No external runtime services are needed by the initial shell.

## Testing

Vitest checks pure domain modules and persistence behaviour as they are introduced. React Testing Library and jsdom cover component rendering and user interactions. Browser testing will be needed for real IndexedDB, local model execution and responsive layout. Keep keyboard operation and focus behaviour part of feature acceptance.
