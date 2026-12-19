# DayPilot

DayPilot is a local-first personal calendar designed to support both visual scheduling and a browser-based AI assistant.

The initial release provides a responsive application shell with month, week and day navigation. Calendar event management, browser persistence and local AI inference are planned for future releases.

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

## Static deployment

Run `npm ci` followed by `npm run build`. Publish the contents of `dist/` to GitHub Pages using a Pages deployment workflow or a publishing branch. Vite's relative base path supports project sites under a repository subpath.

The development and preview servers are local tooling. The deployed app needs only static file hosting.

## Technology

React, strict TypeScript, Vite, Tailwind CSS, FullCalendar, Zustand, Zod, Vitest, React Testing Library, ESLint and Prettier.

## Privacy

DayPilot is designed to keep calendar and conversation data in browser storage. Future inference will run in the browser, with public model asset downloads allowed. No accounts, backend services, cloud storage or API keys are required.

## Project documentation

- [Architecture](docs/architecture.md)
- [Roadmap](ROADMAP.md)
- [Contributor instructions](AGENTS.md)
