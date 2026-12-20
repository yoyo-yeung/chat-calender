# Testing and evaluation

DayPilot uses Vitest for unit and integration checks, React Testing Library for component interaction, and Playwright for browser workflows against the built static site. All standard tests use fictional calendar data and mocked inference.

## Run the checks

Use Node.js 20.19+ on the 20.x line or 22.12+ and npm.

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The GitHub-hosted Linux runner installs Chromium with system dependencies using `npx playwright install --with-deps chromium`. Locally, Microsoft's installed Edge browser can be selected with `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e`. The default Playwright configuration uses its own Chromium distribution.

Playwright launches [serve-pages.ts](../scripts/serve-pages.ts), a test-only static file host that reads the production `dist/` directory. The URL is `http://127.0.0.1:4178/chat-calender/`. Only the repository subpath is served, and missing files return 404. The host serves JavaScript and WASM with their corresponding content types. The deployed application requires only a static file host.

During browser tests, Playwright blocks requests outside the local repository subpath. It replaces the production embedding worker script with synthetic vectors or specific error/loading responses. Runtime asset availability is checked through local HEAD requests. Neither the model weights nor a remote AI API are required for standard CI.

## Coverage

| Area                 | Checks                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Calendar service     | Create, update, delete, search, ranges, conflicts, free slots, stale snapshots, duplicate IDs and imports                                                                                                                                                    |
| Persistence          | Round trips across repository instances, malformed storage, quota/write failures, backup validation                                                                                                                                                          |
| Dates                | Offset-aware timed events, civil date arithmetic, overnight spans, DST gaps and repeated-hour preservation                                                                                                                                                   |
| Basic assistant      | Intent and date extraction, ambiguity, missing information, confirmation, cancellation, overlap and guarded undo                                                                                                                                             |
| OpenRouter assistant | Free-model catalog verification, structured output validation, partial tag edits, target resolution, authentication/rate errors and cancellation                                                                                                             |
| Semantic retrieval   | Cosine ranking, fingerprints, version invalidation, deletion reconciliation, inference failure, cancellation and retry                                                                                                                                       |
| React integration    | Calendar workflows, filters, keyboard navigation, theme, settings, chat and semantic search                                                                                                                                                                  |
| Playwright           | Manual CRUD, chat mutations, search, destructive confirmation/cancellation, persistence, JSON import/export, no WebGPU, failure recovery, mobile/keyboard, duplicate confirmation, cross-tab edits, demo data, lazy assets and repository subpath navigation |

Playwright uses a fixed reference time and the Europe/London timezone. Unit tests use controlled dates and UTC where date interpretation is tested.

## Release validation (20 December 2026)

The following checks ran locally on macOS x64, Node.js 20.19.2 and Microsoft Edge 159.0.4402.72.

| Check                             | Result                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------- |
| Lockfile install                  | `npm ci --no-audit --no-fund` succeeded                                         |
| TypeScript                        | Passed                                                                          |
| ESLint                            | Passed                                                                          |
| Prettier                          | Passed                                                                          |
| Vitest                            | 109/109 tests passed across 11 files (11.21 s)                                  |
| Vite production build             | Passed (6.41 s); existing bundle-size and dependency annotation warnings        |
| Playwright                        | 21/21 tests passed with Edge (22.1 s) against static files at the Pages subpath |
| Local real-model evaluation       | Mean Recall@5 of 1.000 across five synthetic queries                            |
| Actual browser semantic inference | Passed with pinned public model downloads and local WASM runtime                |

The new subpath test verifies relative entry/stylesheet/favicon URLs, the worker module, the ONNX Runtime JavaScript and WASM binary paths and MIME types, missing-file 404s, month/week/day navigation, Today and page refresh. The rest of the browser suite checks persistence and calendar workflows under the same subpath.

A separate isolated real-browser check loaded the built application at `/chat-calender/`, loaded six fictional sample events and searched for “career development” using the unmodified model worker. Four pinned public model asset requests were observed. The worker script, WASM module and WASM binary were served from the repository subpath with HTTP 200. The model returned semantic results including the technical interview. No OpenRouter inference was requested during this check. [Actual semantic search screenshot](screenshots/semantic-search.png).

The public repository now has Pages configured with GitHub Actions as its source. The expected public URL still returned HTTP 404 on the verification date. The GitHub Actions workflow is configured; its first remote CI and deployment run remains pending. See [deployment.md](deployment.md).

## Optional actual model evaluation

```bash
npm run evaluate:semantic -- 5
```

This command downloads public model assets into a temporary-directory cache and runs inference locally in Node.js using CPU. It uses the same pinned q8 model and text representation as browser semantic retrieval. The fixture contains 12 fictional events and five queries with hand-labelled relevant IDs. Recall@K is the proportion of labelled relevant IDs retrieved within K ranked candidates. The evaluation uses the top K results without the application similarity threshold.

| Query                          | Labelled relevant events | Recall@5 (20 Dec 2026) |
| ------------------------------ | -----------------------: | ---------------------: |
| career development             |                        4 |                  1.000 |
| physical exercise and workouts |                        2 |                  1.000 |
| food planning and cooking      |                        2 |                  1.000 |
| personal finances and expenses |                        1 |                  1.000 |
| learning a foreign language    |                        1 |                  1.000 |
| **Mean**                       |                          |              **1.000** |

This result is an actual synthetic evaluation with the selected model. The fixture is small, contains simple concepts and does not measure precision, real-user retrieval quality or device latency. Source data is in [evaluationDataset.ts](../src/features/semantic/domain/evaluationDataset.ts).

## Performance and browser coverage

The earlier [engineering review](engineering-review.md) records measured bundle sizes, contrast checks, desktop/tablet/mobile measurements and a 1,000-event synthetic search test. The release build keeps the same browser application assets and lazy-loading architecture.

Edge was used for the actual local browser runs, while the CI runner is configured for Chromium. Safari, Firefox, mobile hardware and assistive-technology testing remain pending. The optional remote LLM was covered with mock API responses for this release validation.
