# GitHub Pages deployment

DayPilot builds to a directory of static files with Vite. GitHub Pages serves the HTML, JavaScript, CSS, worker scripts and WASM runtime. There are no application APIs or runtime deployment secrets.

## Current repository

- Repository — [yoyo-yeung/chat-calender](https://github.com/yoyo-yeung/chat-calender)
- Default branch — `main`
- Expected site — [https://yoyo-yeung.github.io/chat-calender/](https://yoyo-yeung.github.io/chat-calender/)
- On 20 December 2026, the repository was public and Pages was configured with GitHub Actions as its publishing source. The expected site still returned HTTP 404. The first remote deployment remains pending.

## One-time GitHub configuration

Pages is already configured for the upstream repository. For a new setup or fork, perform these steps with repository administrator access.

1. Open the repository's [Pages settings](https://github.com/yoyo-yeung/chat-calender/settings/pages).
2. Under **Build and deployment**, select **GitHub Actions** from **Source**. Leave the custom domain empty to use the default GitHub Pages URL. Use the supplied `.github/workflows/ci.yml`. GitHub may offer a generated `static.yml` template that uploads the entire repository. DayPilot requires the Vite build and uploads only `dist/`. Retain a single Pages deployment workflow.
3. Commit and push the release changes to `main`. A push to the default branch triggers the workflow. To trigger it manually after pushing, open the [Actions tab](https://github.com/yoyo-yeung/chat-calender/actions), select **CI and Pages**, choose **Run workflow**, select `main` and confirm.
4. Wait for the `checks` job and then the `deploy` job to succeed. The deployment job publishes the tested `dist/` artifact and exposes the URL through the `github-pages` environment.
5. Return to **Settings → Pages** and open **Visit site**. Confirm HTTPS is enabled. If deployment rules are configured for the `github-pages` environment, allow the `main` branch to deploy.

GitHub Actions uses the automatically issued repository token and OpenID Connect permissions for Pages. No application API key or repository runtime secret is required. See [GitHub's publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom workflow instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Workflow

The checks job uses `npm ci`, strict TypeScript checking, ESLint, Prettier, Vitest, the production build and Chromium Playwright tests. The Playwright runner serves only the built static files under `/chat-calender/` and mocks semantic inference.

After successful checks on `main`, the build artifact is uploaded and the dependent deployment job deploys it via the official Pages actions. Pull requests and other branches run checks without deploying. The `github-pages` environment provides the resulting site URL.

## Why the repository subpath works

Vite's `base: './'` generates relative asset references and resolves dynamic imports, the module worker and its WASM runtime against the compiled files. The project uses a single application page, so refreshing the canonical URL requests `index.html` at that path. Calendar view changes and date navigation are local state changes, requiring no server routes.

The semantic worker downloads the pinned model files from Hugging Face on first use and resolves the matching ONNX Runtime JavaScript and WASM binaries from the same static site. These assets are loaded only when semantic search runs. Model download requests contain public model asset paths; event text and inference stay in the worker. HTTPS permits the browser APIs used for local storage and inference.

## Verify locally

```bash
npm ci
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the test-only static host in [scripts/serve-pages.ts](../scripts/serve-pages.ts). It maps `dist/` to `http://127.0.0.1:4178/chat-calender/`, uses the right MIME types and returns 404 for missing assets. It has no server-side application routes or development transforms. To start it manually:

```bash
node --import tsx scripts/serve-pages.ts
```

Open [http://127.0.0.1:4178/chat-calender/](http://127.0.0.1:4178/chat-calender/).

## First published release checklist

- Open the Pages URL with its trailing slash and confirm that the calendar, favicon and styles render.
- Navigate month, week and day views, use Today and reload the page.
- Load sample data or create a fictional event, reload and verify persistence.
- Open the assistant and create a test event through a preview and confirmation.
- Try keyword search, then semantic search with the demo data. Check the loading indicator and verify that the worker, WASM module and binary load from the repository subpath. Public model files download only on first use.
- Export a JSON backup and verify that it contains the versioned calendar data.
- If testing AI mode, supply your own key through the in-memory settings dialog. Basic mode and manual operations remain available without a key.

The local production smoke test is documented in [testing.md](testing.md). A successful Pages deployment and the equivalent remote smoke check are required before marking the demo link as live.
