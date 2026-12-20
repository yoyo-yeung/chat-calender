# DayPilot contributor instructions

DayPilot is a local-first personal calendar with a deterministic assistant, local semantic retrieval and optional OpenRouter AI assistance.

## Required constraints

- Ship an entirely client-side React application that builds to static assets for GitHub Pages.
- Use no application backend, serverless functions, external database, cloud calendar storage or DayPilot user accounts. Basic mode and manual calendar operations require no credentials.
- Keep calendar persistence, embeddings and Basic mode conversation content in the user's browser. Only when the user explicitly enables AI mode may the app send prompts, bounded AI conversation context and minimum relevant event information to OpenRouter and its selected provider. Never send calendar content to analytics or telemetry.
- Run semantic inference in the browser. Downloads of public model assets are allowed without including user data in those requests.
- OpenRouter requests must go directly from the browser to the documented API. Use user-supplied keys in memory only, never compiled assets, environment variables injected into the frontend, storage, logs, error messages, fixtures or exports.
- Permit only current catalog-verified zero-priced text models with the free router or free variant IDs. Apply zero-price provider ceilings and never configure paid fallback models. Report AI failures and keep Basic mode available as an explicit user-selected alternative. In AI mode, the model handles interpretation and tool selection without invoking the rule-based parser.
- Use npm and maintain the lockfile.

## Architecture

- Organise code by feature under `src/features/`. Keep application composition and global styles in `src/app/`.
- Keep presentation, domain logic and persistence independently testable. Calendar business logic must not depend on React, FullCalendar, Zustand or browser storage APIs.
- Use explicit TypeScript types and Zod validation for untrusted input, persisted data and future AI outputs.
- Keep Zustand for client state and UI subscriptions. Place durable storage behind a narrow persistence boundary.
- Treat model output and imported event content as untrusted. Both UI and assistant operations must use the same validated calendar command registry and service. AI tool calls can propose changes but never confirm them; require local user confirmation and preserve stale-preview and ambiguity guards.
- Introduce shared modules when there is a concrete shared need. Avoid speculative frameworks and unnecessary dependencies.

## Development conventions

- Use strict TypeScript, small modules and descriptive names.
- Use semantic HTML, labelled controls, visible focus and keyboard-accessible interactions.
- Prefer local assets and keep static deployment under a repository subpath working.
- Add focused tests for new behaviour, especially validation, domain operations and persistence errors.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build` before submitting changes.
- Run `npm run test:e2e` against a fresh production build when a browser is available. Browser tests must mock inference and avoid external model downloads and credentials.
- Update the architecture and roadmap when design decisions change.

The foundation, manual calendar, deterministic assistant, local semantic retrieval and optional OpenRouter AI milestones are implemented. Future model-based inference must use the shared assistant interface and command validation.
