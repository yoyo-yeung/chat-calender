# DayPilot

DayPilot is a local-first personal calendar with visual scheduling, a local deterministic assistant and optional OpenRouter AI assistance.

DayPilot includes manual calendar management with month, week and day views, date navigation, event editing, keyword search, category filters, light and dark themes, and browser-local persistence. Basic mode uses Chrono Node and deterministic rules to interpret calendar requests entirely in the browser. Optional AI mode uses a user-connected OpenRouter free language model for natural-language command planning. Local semantic retrieval also finds conceptually related events using Transformers.js.

## Calendar features

- Create, edit and delete events using the event editor. Select an event on the calendar or in the event list to edit it.
- Add titles, descriptions, locations, tags, categories and timed or all-day dates.
- Navigate using the previous and next arrows, Today button or date picker.
- Search titles, descriptions, locations, categories and tags, filter by category and date range, or use semantic search.
- Load an optional sample calendar when your calendar is empty.
- Export versioned JSON backups and import them into the calendar. Imports merge events and reject malformed data or duplicate IDs as a whole.

## Conversational assistant

Open the DayPilot assistant alongside the calendar and try the suggested prompts or enter your own request.

| Request              | Example                                                          |
| -------------------- | ---------------------------------------------------------------- |
| Create               | Add lunch tomorrow at 12 pm                                      |
| Create with duration | Schedule a meeting with Alex next Monday at 10 am for 30 minutes |
| Move or rename       | Move my dentist appointment to Friday                            |
| Delete               | Delete my gym session tomorrow                                   |
| Retrieve             | What events do I have next week?                                 |
| Search               | Find all my interview events                                     |
| Search by category   | Find work events                                                 |
| Semantic search      | Find events related to career development                        |
| Summarise            | Summarise my events next week                                    |
| Conflicts            | Check conflicts tomorrow                                         |
| Availability         | When am I free tomorrow afternoon?                               |

The assistant asks for missing information and offers numbered event cards when multiple records match. Select a search result to refer to it with “move it to Friday” or “delete it”. Creation, updates and deletion require a preview and explicit confirmation. Overlapping events are displayed before confirmation. Undo restores the previous state of the last assistant mutation when it is safe to do so.

### Basic mode limitations

- The assistant recognises a defined set of English phrases and handles one request at a time. Unfamiliar phrasing, compound operations and ambiguous alternatives may require rephrasing.
- New timed events default to 60 minutes and the Personal category unless another duration or explicit category is supplied. Specify a date and a start time, or say “all day”. Use AM/PM or a 24-hour clock.
- The assistant supports moving and renaming existing events, preserving duration and other event details by default. Use the manual editor for changes to descriptions, tags, locations and other detailed fields.
- Date-only queries cover complete local calendar days. Weeks start on Monday. Morning is 08:00–12:00, afternoon is 12:00–17:00 and evening is 17:00–21:00. Availability returns continuous gaps of at least 30 minutes by default, including overnight time for multi-day or whole-day ranges.
- Event selection uses stored title matches and optional dates. Keyword searches include descriptions, tags, locations and categories. The assistant asks the user to choose among multiple matches.
- Conversation history, selected events, pending confirmations and assistant undo history are held in memory for the current page session. Undo applies to assistant operations, checks for intervening edits and preserves existing event IDs.
- Bulk mutations, recurring-event generation, external invitations, reminders and general-purpose conversations are outside the supported command set.

Deterministic commands run locally without a model or network request. Explicit semantic search requests can use the optional local sentence embedding model. Neither workflow requires an LLM or API key.

## Optional OpenRouter AI mode

Basic mode is the default and works without an API key. To use AI mode:

1. Open **AI settings** in the header.
2. Create an API key in your [OpenRouter account](https://openrouter.ai/keys) and enter it in the password field.
3. Select **Save key**, then **Test connection**. The test authenticates against the key information endpoint and requests no completion.
4. Choose a verified free text model from the dynamically refreshed list. The default is [openrouter/free](https://openrouter.ai/openrouter/free).
5. Read the data-sharing notice and select **Enable AI mode**. Use **Switch to Basic mode** at any time. Remove the key in AI settings to disconnect.

The app calls OpenRouter's [chat completions API](https://openrouter.ai/docs/quickstart) directly from the browser. It verifies the selected free router or `:free` variant against the current public model catalog before every completion, uses a [zero-price provider ceiling](https://openrouter.ai/docs/guides/routing/provider-selection) for prompt, completion, request and image charges, and supplies no paid fallback models. Model availability, free quotas and supported features may change. Start with the default Free Models Router for automatic free-model selection. All free variants share the account’s daily and per-minute quotas. Use **Test connection** to view the current daily allowance when OpenRouter provides it. A provider capacity limit can occur even with requests remaining, in which case selecting another verified free model may help. DayPilot distinguishes provider overload from the shared per-minute limit when OpenRouter supplies the error source. If no compatible free route is available, AI reports the error and the user can switch to Basic mode. Browser CORS was verified with a public catalog request, key/chat preflights from a GitHub Pages origin, and browser-readable HTTP 401 responses using an intentionally invalid token. Authenticated completions require the user's own key.

On 19 December 2026, [Flint 1.1 (free)](https://openrouter.ai/recursive/flint-v1.1:free) completed a live synthetic DayPilot test covering semantic tool selection, a grounded answer and a tag-edit preview. It is worth trying when available. The free NVIDIA Nemotron 3.5 Super VL model also completed that test, but its [endpoint terms](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free) restrict submission of personal and confidential information. Free model availability changes and these individual tests do not establish a reliability guarantee.

AI mode uses function tools when the model advertises support, or validated JSON commands for text models without tools. The LLM handles conversational interpretation, clarification, tool choice and answers based on actual local tool results. It can use keyword search, local semantic search (`search_similar_events`), date lookups, conflict checks and availability. Follow-up edits can change individual fields or add and remove tags on a selected event while retaining the existing dates and other fields. Every create, update and delete requires a local preview and confirmation. Ambiguous lookup targets require selection. Undo uses the shared local history. Invalid model output or unavailable models produce an error with the option to switch to Basic mode manually. The AI may use multiple free requests to look up events and answer a question, so free-model rate limits still apply.

**Privacy and key handling:** AI mode sends your prompts, bounded recent AI conversation text and relevant event information to OpenRouter and the selected model provider. The app does not transmit your entire calendar upfront. Read operations and selected event context are kept limited, and imported event text is treated as untrusted data. Review [OpenRouter’s privacy policy](https://openrouter.ai/privacy) and your provider/account privacy settings before using AI mode on sensitive events. Calendar data and semantic embeddings remain stored locally.

API keys are kept in page memory only and removed on reload or when the user selects **Remove API key**. Page scripts, browser extensions or development tools with access to the page could read a key while it is connected. The app offers no storage-based key persistence. Switching modes starts a fresh conversation and clears pending confirmations while preserving local events and shared undo history. Requests support cancellation with **Stop request** and a 45-second timeout per API call. Authenticated inference is optional, and the automated tests mock OpenRouter without credentials or inference credits.

## Local semantic search

Enter a concept in the calendar search field and select **Search by meaning**. Results are ranked by cosine similarity and appear in the event list and calendar. The date-range and category filters apply to keyword and semantic search. You can also ask the assistant to “Find events related to career development” or “Find work events related to career development next week”. Ordinary keyword searches continue to work immediately.

### Model and downloads

| Item                     | Details                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model                    | [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), ONNX conversion of [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)                                            |
| Licence                  | Apache-2.0, as listed on the model card                                                                                                                                                                                                          |
| Revision                 | [751bff37182d3f1213fa05d7196b954e230abad9](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)                                                                                                         |
| Precision and embeddings | q8 quantized ONNX, mean pooling and L2 normalisation, 384 dimensions                                                                                                                                                                             |
| Public model assets      | Approximately 23 MB for [quantized weights](https://huggingface.co/Xenova/all-MiniLM-L6-v2/blob/751bff37182d3f1213fa05d7196b954e230abad9/onnx/model_quantized.onnx), plus approximately 0.7 MB tokenizer and small configuration files           |
| Runtime                  | Transformers.js 3.8.1 and single-threaded CPU/WASM inside a Web Worker. The site also serves the approximately 21.6 MB uncompressed WASM asset and worker JavaScript on first semantic use. Transfer sizes depend on static hosting compression. |

The model is loaded on demand when the user requests semantic search or the AI invokes the semantic search tool. Download and loading progress is visible in the search tools and assistant. The worker downloads public model files from the pinned Hugging Face repository and loads runtime assets from the same static site. Embedding inference passes event text and queries to the local worker. The calendar sidebar and Basic mode semantic searches stay local; prompts explicitly sent in AI mode are subject to the OpenRouter privacy boundary described above. See the [Transformers.js pipeline documentation](https://huggingface.co/docs/transformers.js/v3.8.1/pipelines) for runtime details.

The app stores model files in an application-specific Cache Storage cache and event vectors in IndexedDB. Each vector is keyed by event ID, a SHA-256 fingerprint of title, description, category and tags, and a model/text-format version. Edits, imports, deletion, undo and cross-tab calendar updates reconcile existing vectors without loading the model. Date and time changes apply immediately to filtering and reuse vectors when embedded content is unchanged.

Open **Semantic model settings** and uncheck **Enable semantic search** to disable model use without removing its cache. **Clear model and embeddings** disables semantic search, terminates the worker and deletes the app-managed caches. Re-enable semantic search to use it again. Browser-managed HTTP caching of static assets is controlled by the browser. If model loading or inference fails, DayPilot reports the failure and shows keyword matches instead. If IndexedDB is unavailable, semantic search can still run without persistent vector caching where Web Crypto and the worker are supported.

Semantic retrieval returns up to ten candidates with cosine similarity of at least 0.2. This is an uncalibrated retrieval heuristic. Results can contain unrelated events or miss relevant ones, especially with short or unusual descriptions, and the model may truncate very long inputs. Both assistant modes can request semantic retrieval; the local worker performs embedding inference and the command registry preserves the calendar mutation and scheduling safeguards.

### Evaluate retrieval

The synthetic evaluation dataset includes twelve fictional events and five queries with hand-labelled relevant event IDs in [evaluationDataset.ts](src/features/semantic/domain/evaluationDataset.ts). Automated tests use mocked inference and check ranking, filtering, cache invalidation, deletion, fallback and integration.

To run the actual pinned model locally against that fixture:

```bash
npm run evaluate:semantic -- 5
```

The optional Node.js script downloads only public model assets into a temporary directory and reports per-query and mean Recall@K using the top K ranked items without the UI similarity threshold. A local run of this fixture retrieved all labelled relevant IDs in the top five for all five queries (mean Recall@5 of 1.000). The fixture is intentionally small and this result does not estimate performance on real calendars.

## Local data and dates

Events are stored in browser localStorage under `daypilot.calendar`, using a versioned JSON envelope. Data is scoped to the browser profile and site origin. Clearing site storage removes local events, so use JSON export for backups.

Timed events are entered and displayed in the browser's local time zone and stored as UTC timestamps. The editor rejects stale updates or deletions if another tab changes the event. Matching event titles and dates require explicit duplicate confirmation when creating an event. All-day events use date-only values with exclusive end dates internally. The editor displays an inclusive last day for convenience. Nonexistent local times during daylight-saving changes are rejected. Ambiguous repeated local times use the browser's offset selection for new times, and existing instants are preserved when unchanged.

If stored data is unreadable, DayPilot displays an error and blocks writes. Download the original stored data using the recovery button before correcting the stored data, then retry. A failed save leaves the existing stored calendar intact.

## Getting started

Use Node.js 20.19+ on the 20.x line or Node.js 22.12+ and npm.

```bash
npm install
npm run dev
```

Open the local address printed by Vite.

## Development commands

| Command                | Purpose                                          |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Start the development server                     |
| `npm run build`        | Type-check and generate static assets in `dist/` |
| `npm run preview`      | Preview the production build locally             |
| `npm run typecheck`    | Check strict TypeScript types                    |
| `npm run lint`         | Run ESLint                                       |
| `npm run format`       | Format source and documentation                  |
| `npm run format:check` | Check formatting                                 |
| `npm test`             | Run Vitest once                                  |
| `npm run test:watch`   | Run Vitest in watch mode                         |
| `npm run test:e2e`     | Run Playwright against the production preview    |

### Browser tests

Install the Playwright Chromium browser once, build the site, and run the end-to-end suite.

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

With Microsoft Edge already installed, you can run `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` instead of downloading Chromium. Tests use fictional calendar data, mock semantic inference and block external network requests. The CI workflow runs lint, formatting, type checking, Vitest, the build and Playwright.

## Static deployment

Run `npm ci` followed by `npm run build`. Publish the contents of `dist/` to GitHub Pages using a Pages deployment workflow or a publishing branch. Vite's relative base path supports project sites under a repository subpath.

The development and preview servers are local tooling. The deployed app needs only static file hosting.

## Technology

React, strict TypeScript, Vite, Tailwind CSS, FullCalendar, Zustand, Zod, Chrono Node, Transformers.js, IndexedDB, optional OpenRouter, Vitest, React Testing Library, Playwright, ESLint and Prettier.

## Privacy

DayPilot keeps calendar data in browser localStorage and assistant conversations in page memory. Basic mode loads its lazy engine JavaScript from the same static site on first use and requires no external inference. Optional semantic search downloads public model assets and performs all inference locally. Basic mode and the calendar sidebar keep event text and queries on the device. Optional AI mode sends prompts and relevant event information to OpenRouter and its model provider after explicit enablement. Calendar persistence stays local. DayPilot requires no application accounts, backend services or cloud storage, and Basic mode requires no API key.

## Project documentation

- [Engineering and UX review](docs/engineering-review.md)
- [Architecture](docs/architecture.md)
- [Roadmap](ROADMAP.md)
- [Contributor instructions](AGENTS.md)
