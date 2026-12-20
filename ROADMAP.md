# DayPilot roadmap

## 1. Foundation — complete

- Initialise React, TypeScript, Vite and Tailwind.
- Add FullCalendar, Zustand and Zod dependencies.
- Provide a responsive, keyboard-accessible application shell and calendar navigation.
- Configure code quality, component testing and static builds.
- Document architecture and contribution conventions.

## 2. Calendar domain and local persistence — complete

- Define event schemas and calendar date/time semantics.
- Implement and test create, update, delete, search and retrieval operations.
- Implement a versioned localStorage repository with validation, duplicate detection and storage failure handling.
- Connect domain operations and persistence to Zustand state.

## 3. Traditional calendar workflows — complete

- Render stored events in FullCalendar.
- Add accessible event creation, editing and deletion.
- Provide search, event details and useful empty and error states.
- Support categories, tags, locations, all-day events and date navigation.
- Add optional sample events, light and dark themes, and JSON backup import and export.
- Test persistence, validation, date-range queries, overlap detection and manual CRUD.

## 4. Deterministic conversational calendar management — complete

- Implement English intent classification and Chrono Node date extraction.
- Define an extensible assistant engine interface and validated command registry.
- Connect the conversation interface to the shared calendar service, including search, summaries, conflicts and available time slots.
- Clarify ambiguous requests, preview mutations, require confirmation and provide guarded undo.
- Test deterministic date parsing, conversation behaviour and consistency between both interfaces.

## 5. Local semantic retrieval — complete

- Run a pinned sentence embedding model in a local Web Worker with lazy loading.
- Add cosine ranking, category and date-range filters, and persistent IndexedDB embeddings with invalidation and deletion.
- Integrate explicit semantic searches into the sidebar and assistant, with local asset controls and keyword fallback.
- Add a synthetic retrieval evaluation dataset and optional Recall@K script.

## 6. Optional OpenRouter AI assistant — complete

- Connect to verified free models directly from the browser and check model capabilities.
- Add memory-only user API key settings, connection tests and explicit AI mode selection.
- Use the LLM for conversational interpretation, partial event edits, and local semantic search tool selection. Preview ambiguous updates per candidate with individual confirmation buttons and retain the original request through selection.
- Validate tool and structured JSON commands, reuse local previews/confirmation and undo, and support cancellation and explicit Basic mode selection.
- Document external inference privacy and mock OpenRouter in automated tests.

## 7. Optional browser-based LLM inference

- Evaluate local models for browser compatibility and calendar command quality.
- Implement public model asset downloading, caching and progress feedback.
- Run inference locally and handle unsupported devices and resource limits.
- Reuse the assistant engine interface and validated command registry.

## 8. Engineering review and release hardening

- [x] Guard stale manual edits, duplicate schedules, overnight dates, ambiguous numeric dates and interrupted model searches.
- [x] Improve responsive layouts, keyboard navigation, dialog focus, theme persistence, event cards and demo data.
- [x] Lazy-load assistant engines, reuse date-range and embedding validation, and bound sidebar rendering.
- [x] Expand Vitest and add Playwright testing with mocked browser inference and a CI workflow.
- [x] Document measured build sizes, test results and remaining limitations in [the engineering review](docs/engineering-review.md).
- [ ] Verify additional browser engines and assistive technology on the deployed build.
- [ ] Evaluate fully offline application loading and persistent static asset caching.
- [x] Configure checks-gated GitHub Pages deployment and verify the built files, model assets and navigation under the repository subpath locally.
- [x] Prepare the portfolio README, actual screenshots, AI design and testing documentation, and MIT project licence.
- [x] Enable GitHub Actions as the Pages publishing source.
- [ ] Push the release and verify the live public URL.
