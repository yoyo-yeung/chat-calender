# DayPilot architecture

DayPilot is a static, browser-only personal calendar. Manual calendar operations, the local deterministic assistant and optional OpenRouter AI planner share a single calendar service.

## Source layout

```text
src/
  main.tsx
  app/                     Application composition and global styles
  shared/ui/               Common modal focus lifecycle
  features/
    calendar/
      components/          FullCalendar, filters and event editor
      domain/              Event schemas, dates, service and repository contract
      persistence/         Browser localStorage implementation
      state/               Zustand store and service coordination
    assistant/
      application/         Lazy engine session and shared lifecycle
      components/          Collapsible conversation and result cards
      domain/              Assistant engine, intent rules, dates and command registry
      openrouter/          Remote planner, API client, tool schemas and settings
    semantic/
      domain/              Search coordination, ranking, model and evaluation fixture
      persistence/         IndexedDB embedding cache
      worker/              Lazy Transformers.js inference worker and client
      components/          Shared model progress indicator
  test/                    Shared component test setup
```

## Layers and data flow

```mermaid
flowchart TD
    UI[Calendar presentation] --> State[Zustand state]
    Chat[Assistant presentation] --> Session[Lazy assistant session]
    Session --> Engine[Rule-based assistant engine]
    Session -->|Explicit AI mode| AI[OpenRouter assistant engine]
    AI -->|HTTPS, limited context| External[OpenRouter / model provider]
    AI --> Commands[Local command session]
    Engine --> Commands
    Commands --> Validation[Zod command registry]
    Validation --> Service[Calendar service]
    Validation -->|Explicit conceptual search| Semantic[Semantic search]
    UI --> Semantic
    Semantic --> Service
    Semantic --> Embeddings[(IndexedDB vectors)]
    Semantic --> Worker[Transformers.js Web Worker]
    Worker --> ModelCache[(Model asset cache)]
    Commands -->|Refresh after mutations| State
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

Timed inputs require an explicit offset or UTC designator and are normalised to UTC ISO timestamps. The editor converts local times to instants, rejects nonexistent daylight-saving times and preserves unchanged existing instants. New ambiguous repeated local times use the browser's offset selection. All-day events use ISO dates without time zones and remain on the intended calendar dates when the browser time zone changes. End values are exclusive for both kinds of event. Date-only arithmetic uses UTC calendar fields so it is independent of local daylight-saving transitions. The editor converting a timed event ending at midnight to all-day uses the preceding date as its inclusive last day. Range and overlap queries compare timed instants and all-day boundaries using the browser's local time zone.

## Storage and backups

The repository validates the complete envelope and duplicate IDs before returning data or writing a replacement. Malformed storage and unsupported versions remain intact and block mutations. The UI provides retry and raw-data download actions for recovery. Storage failures are surfaced to callers. Successful mutations write the entire validated calendar in a single localStorage operation.

JSON export uses the same versioned envelope. Imports validate the entire payload, reject duplicate or conflicting IDs, and merge the incoming calendar with existing events in one write. Browser storage can be cleared or evicted, so users can maintain backups through export.

The service reads current persisted events before applying each mutation. Manual editing and deletion pass an expected event snapshot and reject stale changes. Manual duplicate schedules require an extra explicit save and assistant previews warn about matching titles and dates. Intentionally repeated events retain unique IDs. Storage events keep other open tabs informed. Truly simultaneous writes in separate tabs are subject to localStorage's lack of multi-document transactions.

## Deterministic assistant

The assistant implements `AssistantEngine`, which accepts text, selection, confirmation, cancellation and undo actions and returns structured replies. The rule-based implementation classifies English requests and extracts dates and times with Chrono Node. It keeps incomplete requests, ambiguous event candidates and pending mutation previews in page memory. Numeric dates that can plausibly be interpreted in both month/day and day/month order require a month name or ISO date. A lazy session loads Basic and AI engines on first use, preserves shared undo history, and cancels requests across mode changes.

The shared command registry validates arguments through Zod and dispatches operations to the same CalendarService instance used by the Zustand store. The engine performs no direct storage operations. Confirmed mutations refresh the store immediately. Updates and deletion compare the current event against the preview snapshot before executing. Creation and updates recheck overlaps before confirmation, and undo checks for intervening edits before reversing a mutation. Deleted events are restored using the validated import path, preserving their IDs.

Conflict pairs and free-slot calculation live in CalendarService and share its event interval semantics, including all-day boundaries. Conversation content and undo history are held in memory. Deterministic assistant requests use bundled JavaScript and no external inference. Its lazy chunk is loaded from the same static site on first interaction. Explicit conceptual searches use the validated search command and the semantic retrieval provider.

## Optional OpenRouter AI mode

`OpenRouterAssistantEngine` implements the existing `AssistantEngine` interface and uses the same `CalendarCommandSession` contract implemented by the local Basic engine. It is a planner, with no independent calendar mutation or storage implementation. An AI command enters the shared validated proposal or read path, using the Zod command registry and CalendarService. Local confirmation, conflict rechecking, target snapshot checks and undo are shared across modes. A model tool call can never confirm a preview.

The browser calls OpenRouter's OpenAI-compatible chat API at `https://openrouter.ai/api/v1/chat/completions`. The client obtains the public model catalog before each completion and accepts only text-input/output models whose IDs are `openrouter/free` or end in `:free` and whose advertised prices are all zero. It requests a zero prompt/completion/request/image price ceiling and does not configure alternative paid models. It enables function calling only when the selected catalog model advertises tools, otherwise it requests a JSON command, using JSON response formatting where advertised. Tool arguments and structured responses are validated locally. Only one command at a time is accepted. Unknown IDs, invalid commands and incomplete results fail safely. For HTTP 429 the client validates the documented rate-limit source and displays fixed, source-specific guidance. Raw API errors and credentials are never exposed. The key check may return the validated daily free-request allowance for the settings panel.

The LLM handles AI mode intent, clarification, tool selection and conversational answers. The planner receives the current request, up to ten bounded recent AI conversation messages, the current date/timezone and a bounded summary of recently selected or retrieved events. Search tools can explicitly request target lookup. A unique match triggers a preview or further planning. For multiple matches, a validated update patch produces individual event previews with explicit confirmation buttons. If the model returns a plain result list before proposing the edit, the original request is retained when the user selects an event. A mutation ID must belong to the current local context and the event snapshot must still match. The model-facing update schema accepts partial field changes and tag additions/removals. These are merged with the current local event and validated through the original command schema before preview. This preserves unchanged dates and other event details.

The `search_similar_events` tool invokes the existing local semantic retrieval provider through the shared search command. Read tool results return bounded summaries to the LLM for grounded answers, while the application renders actual result cards. Each planning phase has a bounded number of model requests. Imported content and tool results are treated as untrusted data. Model-generated prose may be imperfect, so calendar operations and displayed event cards are backed by validated local data.

Connections and AI mode selection are held only in React/page memory. The user may save a key, test it using `GET /api/v1/key`, refresh/select verified free models, enable AI mode after reading the sharing disclosure and remove the key. Requests omit browser cookies and support cancellation and a timeout per request. Auth failures, rate limits, unavailable free models, network failures and invalid model output are reported. Basic mode is always available through explicit selection. AI mode never routes natural-language requests into the deterministic parser. Mode or connection changes cancel ongoing remote requests, clear pending commands and start a new conversation while preserving shared calendar undo history.

## Local semantic retrieval

Calendar search, explicit Basic mode semantic requests and the AI semantic search tool share `SemanticSearch`. The service reads calendar events from CalendarService and uses its existing category and interval semantics to filter candidates before inference. An explicit semantic request first embeds the query and embeds only candidate events whose cached vectors are missing or stale. It ranks vectors by cosine similarity and returns current event records in relevance order. Keyword search remains the default and the fallback for model errors and disabled semantic retrieval.

`WorkerEmbedder` creates a module Web Worker only on the first embedding request. The worker serialises inference through a single Transformers.js feature-extraction pipeline. The pinned [all-MiniLM-L6-v2 ONNX model](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) (Apache-2.0, q8, approximately 24 MB including tokenizer/config) produces normalised 384-dimensional vectors. The worker uses single-threaded WASM to remain compatible with static sites without special cross-origin isolation headers. Vite emits the worker, matching WASM binary and module as separate static assets. Public weight and tokenizer requests are made by the model loader; event and query text are used only in worker memory.

IndexedDB stores vectors under event IDs with a SHA-256 fingerprint of embedded fields and a version string including the model revision, precision, pooling and text representation. A store subscription reconciles vectors after each valid calendar reload, including edits, deletion, undo, imports and storage events from other tabs. Reconciliation reads cached IDs first and fingerprints only events with existing cache entries. Reconciliation never requires the model. Cache reads independently validate version, fingerprint and vector dimensions. Cache operations are serialised within a tab, and search results and writes are checked against the current calendar snapshot to discard stale inference. If the calendar changes during inference, the service retries or returns current keyword results. Date-only changes reuse vectors but affect candidate filtering.

The user can stop an in-flight semantic search, including model loading, and return to keyword results without deleting its cache. Both assistant and sidebar use the same worker, so stopping it also stops other outstanding semantic requests. The preference can also disable retrieval. Clearing semantic data disables retrieval, stops pending inference, clears the IndexedDB vectors and deletes only the app-owned model asset Cache Storage cache. The preference is stored locally and propagated across open tabs. Cache Storage and IndexedDB are browser-scoped; simultaneous writes in multiple tabs are subject to browser storage concurrency, and content/version validation prevents stale vectors from being reused.

## Future optional model inference

A suitable local model and inference runtime will be evaluated for browser compatibility, download size and hardware requirements. Public model assets may be downloaded and cached. Inference should run in a Web Worker where the chosen runtime supports it, keeping the interface responsive.

A future engine may propose typed calendar commands through the same interface and registry. Validate these commands at runtime and pass them through the same calendar service used by the calendar UI. Present ambiguous requests for clarification and consequential changes for user confirmation. Return structured operation results to the conversation. Prompts, event data and model outputs must remain in the browser.

## Static deployment

Vite uses a relative base path (`./`) to support GitHub Pages repository paths and root hosting. The build output in `dist/` contains the application assets. The app currently uses a single page and needs no server routes. If navigation is introduced, use hash-based routing or another approach compatible with static hosting.

Development and test tools run locally under Node.js. The deployed application runs in a browser without an application backend. Basic mode and the calendar require no API credentials. Assistant engine chunks are loaded on demand from static hosting. A service worker for fully offline app loading is still pending. Optional semantic retrieval downloads public model assets on first use. Optional AI mode uses a user-provided OpenRouter key for direct cross-origin requests. Public model catalog CORS, GitHub Pages-origin key/chat preflight headers and browser-readable unauthorized responses have been verified without issuing an authenticated completion.

The CI and Pages workflow installs from the lockfile, runs linting, type checking, Vitest, the build and Playwright against the static subpath. Successful checks on `main` upload the static artifact. A dependent job deploys it to the `github-pages` environment using GitHub Actions permissions. See [deployment.md](deployment.md) for setup and current publishing status.

## Testing

Vitest covers calendar domain operations, validation, persistence, backups, range queries, overlap detection, assistant intent and date extraction, clarification, confirmation and undo. Assistant tests use an injected reference date and UTC timezone. React Testing Library and jsdom exercise rendering, keyboard navigation and manual event workflows. Semantic tests mock inference and exercise cosine ranking, category/date filters, IndexedDB reconciliation, stale in-flight work, fallback and assistant integration. The optional evaluation script runs the pinned model on synthetic labelled events and reports Recall@K. Real-browser checks verify worker execution and public asset loading. OpenRouter tests mock the catalog, key check and completions, covering free-model verification, tool and JSON validation, confirmation, ambiguity, rate limits, auth, network failures, cancellation, partial event edits, semantic tool lookup and explicit Basic mode selection. No real key or API credits are needed in CI.

## End-to-end tests

Playwright runs against a test-only host serving the compiled static files under `/chat-calender/`, with a fixed reference time and Europe/London timezone. The host returns 404 for missing files and serves the runtime binaries with the appropriate content type. The test context blocks external requests and intercepts the worker script for deterministic semantic success, failure and interruption. Chromium is installed in the CI workflow. Neither tests nor production builds require downloading model weights or providing OpenRouter credentials. See [testing.md](testing.md) for the release validation results and the [engineering review](engineering-review.md) for the earlier performance measurements and remaining limitations.
