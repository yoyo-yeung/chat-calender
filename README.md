# DayPilot

DayPilot is a local-first personal calendar designed to support both visual scheduling and a browser-based AI assistant.

DayPilot includes manual calendar management with month, week and day views, date navigation, event editing, keyword search, category filters, light and dark themes, and browser-local persistence. The conversational assistant and local AI inference are planned for future releases.

## Calendar features

- Create, edit and delete events using the event editor. Select an event on the calendar or in the event list to edit it.
- Add titles, descriptions, locations, tags, categories and timed or all-day dates.
- Navigate using the previous and next arrows, Today button or date picker.
- Search titles, descriptions, locations, categories and tags, and filter by category.
- Load an optional sample calendar when your calendar is empty.
- Export versioned JSON backups and import them into the calendar. Imports merge events and reject malformed data or duplicate IDs as a whole.

## Local data and dates

Events are stored in browser localStorage under `daypilot.calendar`, using a versioned JSON envelope. Data is scoped to the browser profile and site origin. Clearing site storage removes local events, so use JSON export for backups.

Timed events are entered and displayed in the browser's local time zone and stored as UTC timestamps. All-day events use date-only values with exclusive end dates internally. The editor displays an inclusive last day for convenience. Nonexistent local times during daylight-saving changes are rejected. Ambiguous repeated local times use the browser's offset selection for new times, and existing instants are preserved when unchanged.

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

## Static deployment

Run `npm ci` followed by `npm run build`. Publish the contents of `dist/` to GitHub Pages using a Pages deployment workflow or a publishing branch. Vite's relative base path supports project sites under a repository subpath.

The development and preview servers are local tooling. The deployed app needs only static file hosting.

## Technology

React, strict TypeScript, Vite, Tailwind CSS, FullCalendar, Zustand, Zod, Vitest, React Testing Library, ESLint and Prettier.

## Privacy

DayPilot keeps calendar data in browser localStorage. Future inference will run in the browser, with public model asset downloads allowed. No accounts, backend services, cloud storage or API keys are required.

## Project documentation

- [Architecture](docs/architecture.md)
- [Roadmap](ROADMAP.md)
- [Contributor instructions](AGENTS.md)
