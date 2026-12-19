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

## 4. Browser-based inference

- Evaluate local models for browser compatibility and calendar command quality.
- Implement public model asset downloading, caching and progress feedback.
- Run inference locally and handle unsupported devices and resource limits.
- Define and validate structured assistant commands.

## 5. Conversational calendar management

- Build the conversation interface.
- Connect validated commands to existing calendar operations.
- Clarify ambiguous requests and confirm consequential mutations.
- Test privacy boundaries, model errors and consistency between both interfaces.

## 6. Release hardening

- Verify browser compatibility, responsiveness and accessibility.
- Evaluate offline application loading and model asset caching.
- Publish and test the static build on GitHub Pages.
