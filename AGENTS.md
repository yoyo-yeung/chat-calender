# DayPilot contributor instructions

DayPilot is a local-first personal calendar with a deterministic conversational assistant and optional future local model inference.

## Required constraints

- Ship an entirely client-side React application that builds to static assets for GitHub Pages.
- Use no backend, serverless functions, external database, cloud storage, accounts, authentication, API keys or paid AI services.
- Keep calendar data and conversation content in the user's browser. Do not transmit either to analytics, telemetry or external inference services.
- Run all future AI inference in the browser. Downloads of public model assets are allowed without including user data in requests.
- Use npm and maintain the lockfile.

## Architecture

- Organise code by feature under `src/features/`. Keep application composition and global styles in `src/app/`.
- Keep presentation, domain logic and persistence independently testable. Calendar business logic must not depend on React, FullCalendar, Zustand or browser storage APIs.
- Use explicit TypeScript types and Zod validation for untrusted input, persisted data and future AI outputs.
- Keep Zustand for client state and UI subscriptions. Place durable storage behind a narrow persistence boundary.
- Treat future assistant output as untrusted. Both UI and assistant operations must use the same calendar domain operations.
- Introduce shared modules when there is a concrete shared need. Avoid speculative frameworks and unnecessary dependencies.

## Development conventions

- Use strict TypeScript, small modules and descriptive names.
- Use semantic HTML, labelled controls, visible focus and keyboard-accessible interactions.
- Prefer local assets and keep static deployment under a repository subpath working.
- Add focused tests for new behaviour, especially validation, domain operations and persistence errors.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build` before submitting changes.
- Update the architecture and roadmap when design decisions change.

The foundation, manual calendar, deterministic conversational assistant and local semantic retrieval milestones are implemented. Future model-based inference must use the shared assistant interface and command validation.
