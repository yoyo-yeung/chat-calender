# DayPilot engineering and UX review

Review completed 19 December 2026. The review covered application composition, calendar domain and persistence, both assistant modes, semantic retrieval and worker lifecycle, configuration, dependencies, tests and project documentation. Existing calendar storage and the static client-side deployment remain the architectural basis. No application backend or new external inference service was introduced.

## Engineering findings and fixes

| Finding                                                                                                                             | Resolution                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A manual editor could overwrite an event changed in another tab.                                                                    | Updates and deletion now accept an expected event snapshot; stale changes produce a recoverable error. Assistant previews and undo retain their existing snapshot checks.                                                                           |
| Date-range filtering and event comparison were repeated across features.                                                            | Shared calendar range and event comparison functions are used by the service, commands, semantic candidates and manual edits. Searching within a date range reads one calendar snapshot.                                                            |
| Ambiguous date-only arithmetic and midnight conversion could shift the intended final day.                                          | Civil date arithmetic uses UTC calendar fields; switching a timed event ending exactly at midnight to all-day keeps the preceding day as its inclusive last date.                                                                                   |
| The English date parser accepted ambiguous numeric dates and interpreted words such as “night” in an event title as separate dates. | Ambiguous numeric dates require a month name or ISO date. Explicit overnight spans retain the next-day end, and unrelated day-part words stay in the title.                                                                                         |
| Repeated event creation could be accidental even with unique IDs.                                                                   | The manual editor warns about a matching title and dates and requires a second save. Assistant previews identify duplicate schedules as well as overlaps.                                                                                           |
| The remote planner depended on a concrete rule engine, and both engines were loaded at startup.                                     | A narrow local command-session contract exposes validated proposals and controls; the lazy assistant session loads engines on first use and preserves shared undo. Request cancellation also covers the lazy-loading boundary.                      |
| Returning to keyword search could leave model loading running.                                                                      | Cancellation stops the shared worker, prevents the interrupted search from retrying automatically, returns keyword matches and permits a new search. Stale worker messages are ignored and invalid response shapes are handled.                     |
| Vector validation, modal focus lifecycle and event date formatting were duplicated.                                                 | These concerns now have shared, independently testable implementations. Cache reconciliation hashes only records with cached embedding IDs and avoids touching newly inserted cache entries from other tabs.                                        |
| Large lists were repeatedly mapped and rendered on model progress updates.                                                          | Calendar event adapters and keyword filtering use memoized snapshots; the sidebar renders 50 entries initially and can reveal more. Search always operates over the full calendar. Conflict detection calculates numeric bounds once per candidate. |
| Optional model assets and errors needed clearer feedback.                                                                           | Both search and chat disclose download and runtime sizes, show loading or failure status, allow cancellation and provide keyword fallback. Import also reports reading progress and errors.                                                         |

All declared production dependencies have an active role. FullCalendar core is a peer dependency of the calendar adapters, Tailwind is used by Vite and the CSS import, and Transformers.js, Chrono, Zustand, Zod and IndexedDB are used by their respective features. Development dependencies are used by the build, linting, formatting, tests or the optional evaluation script. No unused direct package was substantiated during the import/configuration and `npm ls --depth=0` audit. Redundant helpers and repeated business logic were consolidated; no production dependency was added. Playwright is a development dependency.

## User experience and accessibility

- Desktop retains the three-column workspace, with the assistant staying accessible while scrolling. At tablet widths, the assistant sits directly below the calendar instead of waiting for the full sidebar height. On small screens, the compact header includes direct keyboard-accessible assistant navigation.
- Verified real-browser layouts at 1,440 × 900, 850 × 900 and 375 × 812. Each document had the same width as its viewport. At 850 pixels, the assistant begins 16 pixels below the calendar. Mobile month headers no longer overlay the date grid.
- Improved search icon spacing, event time/category labels, calendar accessible event names and focus visibility, assistant result counts, title focus and return focus for dialogs, delete confirmation controls, mini-calendar Home/End and Page Up/Down navigation, and theme preference persistence.
- The six-event sample calendar includes career-related events that work with the semantic example prompt. It is offered only on an empty calendar. AI mode also offers a tag-edit prompt.
- Notifications dismiss automatically after eight seconds, while storage/import errors remain visible. Destructive previews and duplicate warnings still require an explicit action.

Computed CSS colour contrast ratios (foreground against the surface, or white against the primary button background) were checked in the final browser run.

| Pair                             |   Light |    Dark |
| -------------------------------- | ------: | ------: |
| Main text / surface              | 13.34:1 | 13.19:1 |
| Muted text / surface             |  5.00:1 |  7.54:1 |
| Primary button text / background |  6.38:1 |  4.99:1 |

These measured pairs meet a 4.5:1 normal-text contrast threshold. This is a targeted colour and keyboard review; a complete accessibility conformance audit and assistive-technology testing remain pending.

## Measured performance

Measurements use the existing pre-review production build and the final `npm run build` output. Sizes are exact bytes from `dist/assets`; gzip measurements use the same Python gzip compression settings for both builds. They are file-size measurements rather than bandwidth forecasts.

| Startup asset         | Before (bytes) | After (bytes) |  Change |
| --------------------- | -------------: | ------------: | ------: |
| Main JS, uncompressed |        695,061 |       617,479 | −11.16% |
| Main JS, gzip         |        209,481 |       186,970 | −10.75% |
| CSS, uncompressed     |         25,962 |        27,001 |  +4.00% |
| CSS, gzip             |          6,409 |         6,624 |  +3.35% |

The Basic assistant chunk is 70,379 bytes, shared command chunk 2,474 bytes, and AI engine chunk 14,417 bytes. They are deferred to the relevant chat interaction. The worker (877,926 bytes), WASM binary (21,596,019 bytes) and WASM module (44,484 bytes) remain separate assets requested only when semantic inference is used. Public model weights remain an optional first-use download.

In a final isolated Microsoft Edge 159.0.4402.55 run against the local production preview on macOS x64 (Node 20.19.2), the startup resource entries contained only the 617,479-byte JavaScript entry, 27,001-byte stylesheet and 402-byte favicon. There were no assistant engine, worker, WASM or external API requests. Time from local navigation to the visible calendar heading was 495 ms at 1,440 pixels, 343 ms at 850 pixels and 400 ms at 375 pixels. These are individual local headless browser observations, not production latency benchmarks.

For 1,000 fictional timed events, a reload to the first visible sidebar result took 806 ms. The initial sidebar rendered 50 rows while retaining all events in the searchable calendar. Three keyword searches from input fill to the matching result becoming visible took 155, 157 and 148 ms (median 155 ms). These timings include browser automation and are specific to this host and fixture. No live embedding-model latency or quality measurement was performed during this review.

The build still warns about chunks larger than 500 kB (main entry and worker) and two dependency-provided Zod pure-comment annotations. The warnings were preserved and the build completes successfully. The essential calendar and validation libraries contribute to the main entry; splitting them purely to suppress a warning would not reduce the total startup download.

## Validation

Final local validation results:

| Check                                        | Result                                     |
| -------------------------------------------- | ------------------------------------------ |
| npm install of Playwright                    | Passed; package and lockfile updated       |
| `npm run typecheck`                          | Passed                                     |
| `npm run lint`                               | Passed                                     |
| `npm run format:check`                       | Passed                                     |
| `npm test`                                   | 109 passed across 11 files (8.40 s)        |
| `npm run build`                              | Passed (Vite 5.32 s, warnings noted above) |
| `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` | 20 passed, 2 workers (22.0 s)              |

The Vitest suite expanded from 97 to 109 tests. New coverage includes stale manual edits, midnight range queries, duplicate ID storage, ambiguous dates, repeated confirmation, command schema boundaries, interrupted semantic searches and lazy assistant mode lifecycle. Existing tests retain coverage for event CRUD, overlaps, malformed storage, invalid backups, ambiguity, stale assistant previews, undo and model error handling.

Playwright exercises every requested end-to-end workflow: manual create/update/delete, conversational creation, search, destructive action cancellation and confirmation, reload persistence, JSON import/export, no WebGPU and inference failure. Additional checks cover dark mode and keyboard focus, DST gap and repeated hour, corrupted storage, duplicate schedules, cross-tab edits, startup asset loading, a 1,000-event list, semantic cancellation/retry and sample data. Tests use a fixed date and Europe/London timezone, synthetic events, local mocked worker responses and external request blocking. They require no AI credentials, network inference or model-weight downloads. The CI workflow uses Chromium; the local suite ran on installed Edge. The remote workflow has not yet been executed.

## Unresolved issues and limitations

- Static assets support GitHub Pages repository paths. A service worker for fully offline cold reloads remains future work; an engine chunk that has never been loaded needs the static host on first interaction.
- localStorage rewrites the complete versioned calendar and has browser-dependent storage limits. Snapshot guards prevent ordinary stale edits, but genuinely simultaneous writes from separate tabs are still limited by localStorage's lack of transactions. A very large import can temporarily occupy the main thread.
- FullCalendar receives all matching records, and conflict enumeration may still produce quadratically many pairs when many events overlap. The measured 1,000-event fixture establishes a local observation, not a supported maximum calendar size.
- All-day civil dates retain their intended values. Timed event editing uses the browser's current timezone, and selecting which occurrence of a repeated local hour to use for a new event remains a potential UX improvement. Basic language parsing is English and heuristic; users may need explicit dates for unusual phrases.
- Undo is an in-memory assistant history, guarded against intervening modifications. It does not survive refresh and manual changes do not have a general undo stack.
- Semantic inference remains optional. A first use may download public model assets and local runtime files; low-memory browsers, blocked storage or network failures can cause keyword fallback. CI covers the worker protocol and fallback with mocks; a real model download, device-specific inference timings and model quality were not rerun in this review.
- OpenRouter remains the existing opt-in external inference mode; free-provider capacity and model output quality vary. Local validation, actual event cards and explicit mutation confirmation remain authoritative. Model prose itself can be imperfect. A live remote completion was unnecessary for this review and was not requested by the test suite.
- Edge desktop and mobile viewport coverage does not replace testing Safari, Firefox, mobile hardware, screen readers or other assistive technology. Those browser/assistive technology checks and the GitHub Pages deployment smoke test remain on the roadmap.
