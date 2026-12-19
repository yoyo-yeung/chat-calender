# DayPilot roadmap

## 1. Foundation

- Initialise React, TypeScript, Vite and Tailwind.
- Add FullCalendar, Zustand and Zod dependencies.
- Provide a responsive, keyboard-accessible application shell and calendar navigation.
- Configure code quality, component testing and static builds.
- Document architecture and contribution conventions.

## 2. Calendar domain and local persistence

- Define event schemas and calendar date/time semantics.
- Implement and test create, update, delete, search and retrieval operations.
- Introduce a versioned IndexedDB repository with validation and migrations.
- Connect domain operations and persistence to Zustand state.

## 3. Traditional calendar workflows

- Render stored events in FullCalendar.
- Add accessible event creation, editing and deletion.
- Provide search, event details and useful empty and error states.
- Verify persistence across reloads and time-zone edge cases.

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

- Implement local backup export and import.
- Verify browser compatibility, responsiveness and accessibility.
- Evaluate offline application loading and model asset caching.
- Publish and test the static build on GitHub Pages.
