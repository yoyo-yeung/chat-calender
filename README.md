# DayPilot

**A local-first personal calendar with conversational scheduling and on-device semantic search.**

DayPilot is a browser-based calendar built to explore how a useful personal productivity application can combine deterministic business logic, local AI inference and optional language-model tool calling while remaining deployable as a static website.

**GitHub Pages demo target** — [yoyo-yeung.github.io/chat-calender](https://yoyo-yeung.github.io/chat-calender/). The first Pages deployment is pending (verified 20 December 2026). [Deployment guide](docs/deployment.md).

![DayPilot desktop calendar showing sample events and assistant prompts](docs/screenshots/calendar-desktop.png)

## Features

- **Calendar management** — month, week and day views, event editing, all-day and timed events, categories, descriptions, locations and tags.
- **Conversational scheduling** — create, move, rename, delete and retrieve events, check conflicts and find available time. Previews, explicit confirmations and guarded undo protect calendar changes.
- **Local semantic search** — find conceptually related events through 384-dimensional sentence embeddings computed in a browser worker.
- **Optional AI mode** — connect a personal OpenRouter key, choose a verified free model and use natural-language tool calling, including granular event edits.
- **Browser-local data** — versioned localStorage, JSON import/export, storage recovery and IndexedDB embedding caching.
- **Responsive interface** — light and dark themes, keyboard navigation, accessible dialogs and an optional six-event demo calendar.

### Screenshots

The following screenshots were captured from the built application using fictional sample events.

<table>
  <tr>
    <td><img src="docs/screenshots/assistant-preview.png" alt="Chat assistant preview of a proposed event with confirmation controls" width="720"></td>
    <td><img src="docs/screenshots/mobile-dark.png" alt="Mobile calendar in dark mode" width="250"></td>
  </tr>
  <tr>
    <td>Conversational event confirmation</td>
    <td>Responsive dark theme</td>
  </tr>
</table>

## Talk to your calendar

Start with **Load sample events** on an empty calendar, then open the assistant. Basic mode is available immediately without an API key.

| You                                         | DayPilot                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| “Add lunch tomorrow at 12 pm”               | Shows the proposed event and any overlaps.                                                 |
| “Confirm”                                   | Creates the event through the shared calendar service.                                     |
| “What events do I have next week?”          | Returns matching calendar events as selectable cards.                                      |
| “When am I free tomorrow afternoon?”        | Calculates available intervals using the actual event schedule.                            |
| “Find events related to career development” | Runs semantic search locally and returns relevant event cards.                             |
| “Delete my gym session tomorrow”            | Resolves the target and requests confirmation, including a choice if several events match. |

For example, with an empty calendar:

> **You:** Add lunch tomorrow at 12 pm.
>
> **DayPilot:** Review the proposed event and confirm.
>
> **You:** Confirm.
>
> **DayPilot:** Created “lunch”.

When an AI update matches multiple records, DayPilot can display a proposed update for each event with its own **Confirm update** button. Choose the event whose change you want to apply. If the model first returns a plain event list, selecting a card continues the original edit request. Deletion still requires an explicit confirmation preview.

In AI mode, follow-ups such as “Add the tag follow-up to my technical interview” can propose a partial field update while preserving the event's other fields. Model wording and retrieval results vary. All mutations use the same local preview, confirmation and validation lifecycle.

## Architecture

```mermaid
flowchart LR
    UI[React calendar and chat] --> State[Zustand]
    State --> Service[CalendarService]
    UI --> Session[Assistant session]
    Session --> Basic[Basic parser / Chrono Node]
    Session --> AI[Optional OpenRouter planner]
    AI -. Opt-in HTTPS .-> Provider[OpenRouter / model provider]
    Basic --> Commands[Validated calendar commands]
    AI --> Commands
    Commands --> Service
    Service --> Repo[EventRepository]
    Repo --> Storage[(Browser localStorage)]
    Commands --> Semantic[Semantic retrieval]
    UI --> Semantic
    Semantic --> Service
    Semantic --> Vectors[(IndexedDB embeddings)]
    Semantic --> Worker[Transformers.js Web Worker]
    Worker --> Assets[(Local model asset cache)]
```

DayPilot separates React presentation, typed calendar domain logic and persistence. Both the traditional interface and chat use the same CalendarService, with independent runtime validation at data boundaries.

### Design decisions

| Decision                          | Reason and trade-off                                                                                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static, backend-free architecture | Simplifies deployment and removes the need for account management, hosted databases and server-side maintenance. Browser storage and resources determine capacity.                                                                                   |
| localStorage and IndexedDB        | Small calendars can be persisted directly in the browser. IndexedDB handles embedding vectors; exports provide portable backups. Data is scoped to the browser profile and origin, and localStorage has quota and cross-tab transaction limitations. |
| Two assistant modes               | Basic mode is predictable and needs no credentials. Optional AI mode understands richer phrasing and can choose tools through a language model, with provider latency, quotas and a separate privacy boundary.                                       |
| Validate AI output before use     | Model output is untrusted. Zod schemas, actual event IDs, snapshot checks and user confirmation constrain which operations can reach the domain service.                                                                                             |
| Deterministic calendar operations | Time arithmetic, overlap detection, conflict resolution, persistence and undo are reproducible domain operations. A language model proposes actions; the service applies validated changes.                                                          |

Read the [architecture](docs/architecture.md) and [AI design](docs/ai-design.md) for details.

## Assistant modes and local AI

| Capability              | Basic mode                    | AI mode (OpenRouter)                                      | Local conversational LLM                                |
| ----------------------- | ----------------------------- | --------------------------------------------------------- | ------------------------------------------------------- |
| Status                  | Implemented, default          | Implemented, optional                                     | Future work                                             |
| Language interpretation | English rules and Chrono Node | Selected remote language model                            | Planned on-device language model                        |
| Tools                   | Shared validated commands     | Shared validated commands via tool calling or JSON        | Planned reuse of the command interface                  |
| Credentials             | None                          | User-provided OpenRouter key                              | None expected                                           |
| Data processing         | Browser only                  | Opt-in prompts and bounded event context sent to provider | Intended browser-only inference                         |
| Runtime cost            | Bundled JavaScript            | Free-model availability, network and quotas               | Model downloads and device memory would need evaluation |

Local semantic search uses a sentence embedding model independently of conversational processing. The current on-device model supports retrieval of related concepts. A generative browser LLM remains a roadmap item.

To enable AI mode, open **AI settings**, enter and save your own key, test the connection and select a verified free model. Review the data-sharing notice before enabling AI. Keys are kept in page memory and cleared on reload or removal. [OpenRouter keys](https://openrouter.ai/keys).

## Semantic search

```mermaid
flowchart LR
    Query[Search query] --> Filter[Category and date filters]
    Calendar[Calendar event records] --> Filter
    Filter --> Events[Title / description / category / tags]
    Events --> Cache{Current cached vectors?}
    Cache -->|Miss or stale| Embed[Local worker inference]
    Cache -->|Hit| Compare[Cosine similarity]
    Query --> Embed
    Embed --> Compare
    Embed -->|Event vectors| Store[(IndexedDB)]
    Compare --> Results[Ranked event cards]
    Embed -. Failure or disabled .-> Keyword[Keyword search]
```

The embedding model runs in a dedicated Web Worker using single-threaded CPU/WASM. Event and query embeddings are compared using cosine similarity after local category and date filtering. Up to ten results above the current similarity threshold are returned.

Vectors are cached in IndexedDB with an event-content fingerprint and model version. Updates invalidate stale embeddings, and deleted events remove cached records. Model loading is lazy, cancelable and falls back to keyword search on failure.

| Model property   | Value                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Embedding model  | [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2)                                                                                                        |
| Model licence    | Apache-2.0, from the model card                                                                                                                                                  |
| Revision         | [751bff37182d3f1213fa05d7196b954e230abad9](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)                                         |
| Embeddings       | q8 ONNX, mean pooling, L2-normalised, 384 dimensions                                                                                                                             |
| First-use assets | Approximately 24 MB of public model files plus a 21.6 MB uncompressed WASM runtime and worker assets                                                                             |
| Requirements     | Modern browser with JavaScript, Web Workers, WebAssembly and Web Crypto on a secure context (HTTPS or localhost). CPU/WASM inference works without WebGPU in supported browsers. |

Model assets can be disabled or cleared in **Semantic model settings**. [Actual semantic search screenshot](docs/screenshots/semantic-search.png). Storage, memory and download performance depend on the browser and device. No fixed minimum RAM or GPU requirement has been measured. Remote OpenRouter models have their own licences and provider terms.

## Technology stack

| Layer                      | Technology                                                                       |
| -------------------------- | -------------------------------------------------------------------------------- |
| Frontend                   | React, TypeScript (strict), Vite, Tailwind CSS                                   |
| Calendar                   | FullCalendar                                                                     |
| State and validation       | Zustand, Zod                                                                     |
| Browser persistence        | localStorage, IndexedDB via idb                                                  |
| Natural language           | Chrono Node, deterministic English parsing                                       |
| Local semantic AI          | Transformers.js, ONNX Runtime Web, Web Worker                                    |
| Optional conversational AI | OpenRouter OpenAI-compatible API                                                 |
| Engineering                | npm, Vitest, React Testing Library, Playwright, ESLint, Prettier, GitHub Actions |

## Getting started

Requires Node.js 20.19+ on the 20.x line or 22.12+ and npm.

```bash
git clone https://github.com/yoyo-yeung/chat-calender.git
cd chat-calender
npm ci
npm run dev
```

Open the local URL printed by Vite. The calendar, Basic assistant and keyword search work without configuration.

| Command                          | Purpose                                                   |
| -------------------------------- | --------------------------------------------------------- |
| `npm run dev`                    | Start Vite development                                    |
| `npm run build`                  | Type-check and create static files in `dist/`             |
| `npm run preview`                | Preview the production build                              |
| `npm run typecheck`              | Check TypeScript                                          |
| `npm run lint`                   | Run ESLint                                                |
| `npm run format:check`           | Verify formatting                                         |
| `npm test`                       | Run unit and integration tests                            |
| `npm run test:e2e`               | Exercise the production build under its Pages subpath     |
| `npm run evaluate:semantic -- 5` | Evaluate the actual pinned model against fictional events |

## Testing and evaluation

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Standard tests use mocked inference and block external requests. Playwright uses a static-files-only local host at `/chat-calender/` to check the same relative paths used by GitHub Pages. Tests cover manual and chat operations, persistence, backups, ambiguity, DST, worker initialisation failure, cancellation, keyboard access and responsive layouts.

The optional real-model evaluation uses twelve fictional events and five hand-labelled queries. The evaluation on 20 December 2026 obtained **mean Recall@5 = 1.000** on this small fixture. The result describes this fixture only. See [testing and evaluation](docs/testing.md) for reproducible commands and per-query results.

## Deployment

GitHub Actions installs from the lockfile, runs checks, builds and tests the static application, and deploys the artifact after successful checks on `main`. The upstream repository has Pages enabled with GitHub Actions as the publishing source. For a fork or new repository, select **Settings → Pages → Build and deployment → Source → GitHub Actions**.

Vite's relative base (`./`) supports the repository subpath and static asset URLs. There are no client-side routes requiring server rewrites. The [deployment guide](docs/deployment.md) includes the exact setup and verification steps.

## Privacy

Calendar records are stored in localStorage on the current site origin. Semantic embeddings and downloaded public model files are cached locally. Basic assistant commands and semantic inference run on the device. Downloaded public model assets do not include user calendar content.

AI mode is optional and sends prompts, a bounded conversation history and relevant event summaries to OpenRouter and its model provider. Calendar storage remains local. Review provider privacy policies before enabling AI for sensitive information. API keys are held in page memory, so connected keys are accessible to scripts with access to the page while the session is open. [OpenRouter privacy policy](https://openrouter.ai/privacy).

## Limitations and roadmap

- Basic mode understands a defined set of English commands. Ambiguous dates and unsupported phrases may require clarification.
- Language-model output can be imperfect, and free endpoints can be rate limited or unavailable.
- Local search uses a small embedding model with an uncalibrated ranking threshold; retrieval quality varies.
- localStorage has capacity and concurrent-write limitations. Export backups before clearing browser data.
- Undo history is session-local. Recurrence, invitations, reminders, full offline cold reloads and a local generative LLM remain future work.
- The current production build has larger-chunk warnings. Additional Safari, Firefox and assistive-technology testing is pending.

## Documentation

- [Architecture](docs/architecture.md)
- [AI design](docs/ai-design.md)
- [Testing and evaluation](docs/testing.md)
- [GitHub Pages deployment](docs/deployment.md)
- [Engineering review](docs/engineering-review.md)
- [Roadmap](ROADMAP.md)
- [Contributor instructions](AGENTS.md)

## Licence

DayPilot is available under the [MIT License](LICENSE). Third-party libraries, model weights and remote model providers remain subject to their respective licences and terms.
