import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import type { CalendarEvent } from '../src/features/calendar/domain/event';

const storageKey = 'daypilot.calendar';
const now = '2026-12-19T09:00:00Z';
const design: CalendarEvent = {
  id: 'design-review',
  title: 'Design review',
  description: 'Fictional test meeting',
  category: 'work',
  tags: ['design'],
  allDay: false,
  start: '2026-12-19T12:00:00.000Z',
  end: '2026-12-19T13:00:00.000Z',
};

const controls = (page: Page) =>
  page.getByRole('complementary', { name: 'Calendar controls' });
const assistant = (page: Page) =>
  page.getByRole('complementary', { name: 'DayPilot assistant' });
const eventButton = (page: Page, title: string) =>
  controls(page).getByRole('button', { name: new RegExp(title) });

async function savedEvents(page: Page): Promise<CalendarEvent[]> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"events":[]}').events,
    storageKey,
  );
}

async function seed(page: Page, events: CalendarEvent[]) {
  await page.evaluate(
    ({ storageKey, events }) =>
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, events })),
    { storageKey, events },
  );
  await page.reload();
}

async function createEvent(page: Page, title: string) {
  await controls(page).getByRole('button', { name: 'New event' }).click();
  const editor = page.getByRole('dialog', { name: 'New event' });
  await editor.getByLabel('Title').fill(title);
  await editor.getByLabel('Start', { exact: true }).fill('2026-12-19T23:00');
  await editor.getByLabel('End', { exact: true }).fill('2026-12-20T01:00');
  await editor.getByRole('button', { name: 'Save event' }).click();
  await expect(editor).toBeHidden();
}

async function chat(page: Page, text: string) {
  const input = assistant(page).getByRole('textbox', {
    name: 'Message DayPilot',
  });
  await input.fill(text);
  await input.press('Enter');
}

// The production worker URL is intercepted with synthetic inference. All other
// external requests are blocked, so CI cannot download weights or use AI credits.
async function mockWorker(context: BrowserContext, fail = false) {
  await context.route(/\/assets\/embedding\.worker-[^/]+\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `self.onmessage = ({data}) => {
      self.postMessage({type:'progress',progress:{phase:'loading'}});
      if (${fail}) self.postMessage({type:'error',id:data.id,message:'Synthetic model initialization failure'});
      else self.postMessage({type:'result',id:data.id,vectors:data.texts.map(() => [1,...Array(383).fill(0)])});
    };`,
    }),
  );
}

test.beforeEach(async ({ context, page, baseURL }) => {
  const site = new URL(baseURL!);
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === site.origin &&
      url.pathname.startsWith(site.pathname) &&
      !url.pathname.endsWith('.wasm')
      ? route.continue()
      : route.abort();
  });
  await page.clock.setFixedTime(new Date(now));
  await page.goto('./');
  await expect(
    page.getByRole('heading', { name: 'DayPilot', exact: true }),
  ).toBeVisible();
});

test('creates a timed event spanning midnight manually', async ({ page }) => {
  await createEvent(page, 'Late shift');
  await expect(eventButton(page, 'Late shift')).toBeVisible();
  expect(await savedEvents(page)).toMatchObject([
    {
      title: 'Late shift',
      start: '2026-12-19T23:00:00.000Z',
      end: '2026-12-20T01:00:00.000Z',
    },
  ]);
});

test('updates an event and retains its ID and dates', async ({ page }) => {
  await seed(page, [design]);
  await eventButton(page, 'Design review').click();
  const editor = page.getByRole('dialog', { name: 'Edit event' });
  await editor.getByLabel('Title').fill('Portfolio review');
  await editor.getByRole('button', { name: 'Save event' }).click();
  await expect(eventButton(page, 'Portfolio review')).toBeVisible();
  expect(await savedEvents(page)).toEqual([
    { ...design, title: 'Portfolio review' },
  ]);
});

test('manually cancels and confirms deletion', async ({ page }) => {
  await seed(page, [design]);
  await eventButton(page, 'Design review').click();
  const editor = page.getByRole('dialog', { name: 'Edit event' });
  await editor.getByRole('button', { name: 'Delete event' }).click();
  await editor.getByRole('button', { name: 'Keep event' }).click();
  expect(await savedEvents(page)).toEqual([design]);
  await editor.getByRole('button', { name: 'Delete event' }).click();
  await editor.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByText('Your calendar is empty')).toBeVisible();
  expect(await savedEvents(page)).toEqual([]);
});

test('creates a calendar event through a chat preview and confirmation', async ({
  page,
}) => {
  await chat(page, 'Add lunch tomorrow at 12 pm');
  await expect(
    assistant(page).getByRole('button', { name: 'Confirm', exact: true }),
  ).toBeVisible();
  expect(await savedEvents(page)).toEqual([]);
  await assistant(page)
    .getByRole('button', { name: 'Confirm', exact: true })
    .click();
  await expect(eventButton(page, 'lunch')).toBeVisible();
  expect(await savedEvents(page)).toMatchObject([
    { title: 'lunch', start: '2026-12-20T12:00:00.000Z' },
  ]);
});

test('filters events by keyword and category', async ({ page }) => {
  await seed(page, [
    design,
    { ...design, id: 'walk', title: 'Afternoon walk', category: 'health' },
  ]);
  await controls(page)
    .getByRole('searchbox', { name: 'Search' })
    .fill('review');
  await expect(eventButton(page, 'Design review')).toBeVisible();
  await expect(eventButton(page, 'Afternoon walk')).toHaveCount(0);
  await controls(page).getByRole('radio', { name: 'Health' }).check();
  await expect(eventButton(page, 'Design review')).toHaveCount(0);
  await controls(page).getByRole('searchbox', { name: 'Search' }).clear();
  await expect(eventButton(page, 'Afternoon walk')).toBeVisible();
});

test('chat cancellation preserves a destructive target and confirmation deletes it', async ({
  page,
}) => {
  await seed(page, [design]);
  await chat(page, 'Delete design review');
  await expect(
    assistant(page).getByRole('button', { name: 'Confirm deletion' }),
  ).toBeVisible();
  await assistant(page)
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  expect(await savedEvents(page)).toEqual([design]);
  await chat(page, 'Delete design review');
  await assistant(page)
    .getByRole('button', { name: 'Confirm deletion' })
    .click();
  await expect(page.getByText('Your calendar is empty')).toBeVisible();
  expect(await savedEvents(page)).toEqual([]);
});

test('persists events and selected theme across reload', async ({ page }) => {
  await createEvent(page, 'Persisted event');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await page.reload();
  await expect(eventButton(page, 'Persisted event')).toBeVisible();
  await expect(page.locator('.daypilot')).toHaveAttribute('data-theme', 'dark');
  expect(await savedEvents(page)).toMatchObject([{ title: 'Persisted event' }]);
});

test('imports and exports JSON and preserves events after invalid import', async ({
  page,
}) => {
  const file = controls(page).getByLabel('Import JSON');
  await file.setInputFiles({
    name: 'calendar.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, events: [design] })),
  });
  await expect(eventButton(page, 'Design review')).toBeVisible();
  await file.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('invalid'),
  });
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await savedEvents(page)).toEqual([design]);
  const downloadPromise = page.waitForEvent('download');
  await controls(page).getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(JSON.parse(Buffer.concat(chunks).toString())).toEqual({
    version: 1,
    events: [design],
  });
});

test('works without WebGPU and uses mocked local semantic inference', async ({
  context,
  page,
}) => {
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', {
      value: undefined,
      configurable: true,
    }),
  );
  await mockWorker(context);
  await seed(page, [design]);
  expect(
    await page.evaluate(() => Reflect.get(navigator, 'gpu')),
  ).toBeUndefined();
  await controls(page)
    .getByRole('searchbox', { name: 'Search' })
    .fill('career development');
  await controls(page)
    .getByRole('button', { name: 'Search by meaning' })
    .click();
  await expect(
    controls(page).getByRole('heading', { name: /Related events/ }),
  ).toBeVisible();
  await expect(eventButton(page, 'Design review')).toBeVisible();
});

test('falls back to keyword results when local AI initialization fails', async ({
  context,
  page,
}) => {
  await mockWorker(context, true);
  await seed(page, [design]);
  await controls(page)
    .getByRole('searchbox', { name: 'Search' })
    .fill('Design');
  await controls(page)
    .getByRole('button', { name: 'Search by meaning' })
    .click();
  await expect(
    page.getByText('Semantic model unavailable. Showing keyword matches.'),
  ).toBeVisible();
  await expect(eventButton(page, 'Design review')).toBeVisible();
  expect(await savedEvents(page)).toEqual([design]);
  await createEvent(page, 'Still usable');
  expect(await savedEvents(page)).toHaveLength(2);
});

test('mobile layout, assistant navigation, keyboard focus and dark theme', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to calendar' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Go to assistant' }).click();
  await expect(
    page.getByRole('heading', { name: 'DayPilot assistant' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await expect(page.locator('.daypilot')).toHaveAttribute('data-theme', 'dark');
  const width = await page.evaluate(() => ({
    viewport: innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.viewport);
  await controls(page).getByRole('button', { name: 'New event' }).click();
  await expect(page.getByRole('dialog').getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(
    controls(page).getByRole('button', { name: 'New event' }),
  ).toBeFocused();
});

test('rejects skipped DST times and preserves all-day dates', async ({
  page,
}) => {
  await controls(page).getByRole('button', { name: 'New event' }).click();
  const editor = page.getByRole('dialog', { name: 'New event' });
  await editor.getByLabel('Title').fill('DST test');
  await editor.getByLabel('Start', { exact: true }).fill('2026-03-29T01:30');
  await editor.getByLabel('End', { exact: true }).fill('2026-03-29T03:00');
  await editor.getByRole('button', { name: 'Save event' }).click();
  await expect(editor.getByRole('alert')).toContainText('daylight-saving');
  expect(await savedEvents(page)).toEqual([]);
  await editor.getByLabel('All-day event').check();
  await editor.getByLabel('Start', { exact: true }).fill('2026-03-29');
  await editor.getByLabel('Last day (inclusive)').fill('2026-03-29');
  await editor.getByRole('button', { name: 'Save event' }).click();
  expect(await savedEvents(page)).toMatchObject([
    { allDay: true, start: '2026-03-29', end: '2026-03-30' },
  ]);
});

test('corrupted storage remains recoverable and blocks new events', async ({
  page,
}) => {
  await page.evaluate(
    (key) => localStorage.setItem(key, 'corrupted calendar'),
    storageKey,
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText(
    'Stored calendar data is invalid',
  );
  await expect(
    controls(page).getByRole('button', { name: 'New event' }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Download stored data' }),
  ).toBeEnabled();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe('corrupted calendar');
});

test('warns before creating an identical schedule and only saves on explicit confirmation', async ({
  page,
}) => {
  await seed(page, [design]);
  await controls(page).getByRole('button', { name: 'New event' }).click();
  const editor = page.getByRole('dialog', { name: 'New event' });
  await editor.getByLabel('Title').fill(design.title);
  await editor.getByLabel('Start', { exact: true }).fill('2026-12-19T12:00');
  await editor.getByLabel('End', { exact: true }).fill('2026-12-19T13:00');
  await editor.getByRole('button', { name: 'Save event' }).click();
  await expect(editor.getByRole('alert')).toContainText('same title and dates');
  expect(await savedEvents(page)).toEqual([design]);
  await editor.getByRole('button', { name: 'Save duplicate' }).click();
  expect(await savedEvents(page)).toHaveLength(2);
  expect(new Set((await savedEvents(page)).map((event) => event.id)).size).toBe(
    2,
  );
});

test('preserves the original repeated DST-hour instant on a title-only edit', async ({
  page,
}) => {
  const repeated = {
    ...design,
    start: '2026-10-25T01:15:00.000Z',
    end: '2026-10-25T01:45:00.000Z',
  };
  await seed(page, [repeated]);
  await eventButton(page, 'Design review').click();
  const editor = page.getByRole('dialog', { name: 'Edit event' });
  await expect(editor.getByLabel('Start', { exact: true })).toHaveValue(
    '2026-10-25T01:15',
  );
  await editor.getByLabel('Title').fill('Repeated hour');
  await editor.getByRole('button', { name: 'Save event' }).click();
  expect(await savedEvents(page)).toEqual([
    { ...repeated, title: 'Repeated hour' },
  ]);
});

test('rejects a stale manual edit after another tab changes the event', async ({
  context,
  page,
}) => {
  await seed(page, [design]);
  await eventButton(page, 'Design review').click();
  const editor = page.getByRole('dialog', { name: 'Edit event' });
  const otherTab = await context.newPage();
  await otherTab.goto('./');
  await otherTab.evaluate(
    ({ storageKey, design }) =>
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          version: 1,
          events: [{ ...design, title: 'Changed in another tab' }],
        }),
      ),
    { storageKey, design },
  );
  await otherTab.close();
  await editor.getByLabel('Title').fill('Stale edit');
  await editor.getByRole('button', { name: 'Save event' }).click();
  await expect(editor.getByRole('alert')).toContainText(
    'changed while the editor was open',
  );
  expect(await savedEvents(page)).toEqual([
    { ...design, title: 'Changed in another tab' },
  ]);
});

test('keeps optional inference assets out of startup and loads the basic assistant on demand', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Calendar', exact: true }),
  ).toBeVisible();
  expect(
    requests.some((url) =>
      /RuleBasedAssistantEngine|OpenRouterAssistantEngine|embedding\.worker|\.wasm/.test(
        url,
      ),
    ),
  ).toBe(false);
  await chat(page, 'What events do I have tomorrow?');
  await expect(
    assistant(page).getByText('No matching events found.'),
  ).toBeVisible();
  expect(requests.some((url) => url.includes('RuleBasedAssistantEngine'))).toBe(
    true,
  );
  expect(
    requests.some((url) =>
      /OpenRouterAssistantEngine|embedding\.worker|\.wasm/.test(url),
    ),
  ).toBe(false);
});

test('searches all records while bounding the initial sidebar list', async ({
  page,
}) => {
  const events = Array.from({ length: 1000 }, (_, index) => ({
    ...design,
    id: `event-${index}`,
    title: `Review ${index}`,
    start: `2026-12-${String((index % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
    end: `2026-12-${String((index % 28) + 1).padStart(2, '0')}T13:00:00.000Z`,
  }));
  await seed(page, events);
  await expect(controls(page).locator('.event-list-button')).toHaveCount(50);
  await controls(page)
    .getByRole('button', { name: 'Show more events' })
    .click();
  await expect(controls(page).locator('.event-list-button')).toHaveCount(100);
  await controls(page)
    .getByRole('searchbox', { name: 'Search' })
    .fill('Review 999');
  await expect(eventButton(page, 'Review 999')).toBeVisible();
  await expect(controls(page).locator('.event-list-button')).toHaveCount(1);
});

test('stops model loading and successfully starts a new semantic search', async ({
  context,
  page,
}) => {
  await context.route(/\/assets\/embedding\.worker-[^/]+\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "self.onmessage=()=>self.postMessage({type:'progress',progress:{phase:'loading'}});",
    }),
  );
  await seed(page, [design]);
  await controls(page)
    .getByRole('searchbox', { name: 'Search' })
    .fill('Design');
  await controls(page)
    .getByRole('button', { name: 'Search by meaning' })
    .click();
  await expect(controls(page).getByText('Loading local model…')).toBeVisible();
  await controls(page)
    .getByRole('button', { name: 'Return to keyword search' })
    .click();
  await expect(controls(page).getByText('Loading local model…')).toHaveCount(0);
  await expect(eventButton(page, 'Design review')).toBeVisible();
  await mockWorker(context);
  await controls(page)
    .getByRole('button', { name: 'Search by meaning' })
    .click();
  await expect(
    controls(page).getByRole('heading', { name: /Related events/ }),
  ).toBeVisible();
});

test('loads useful demo data only into an empty calendar', async ({ page }) => {
  await page.getByRole('button', { name: 'Load sample events' }).click();
  await expect(eventButton(page, 'Technical interview')).toBeVisible();
  await expect(eventButton(page, 'Coding practice')).toBeVisible();
  expect(await savedEvents(page)).toHaveLength(6);
  await expect(
    page.getByRole('button', { name: 'Load sample events' }),
  ).toHaveCount(0);
});

test('serves the Pages subpath, static runtime assets and calendar navigation', async ({
  page,
  request,
  baseURL,
}) => {
  const site = new URL(baseURL!);
  const [entry, stylesheet, favicon] = await page.evaluate(() => [
    document.querySelector<HTMLScriptElement>('script[type="module"]')!.src,
    document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!.href,
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href,
  ]);
  for (const asset of [entry, stylesheet, favicon]) {
    expect(asset.startsWith(site.href)).toBe(true);
    expect((await request.head(asset)).ok()).toBe(true);
  }

  // Resolve the real worker and ONNX runtime paths from production modules.
  const bundle = await (await request.get(entry)).text();
  const workerName = bundle.match(/embedding\.worker-[\w-]+\.js/)?.[0];
  expect(workerName).toBeTruthy();
  const workerURL = new URL('assets/' + workerName, site);
  const worker = await request.get(workerURL.href);
  expect(worker.ok()).toBe(true);
  const source = await worker.text();
  for (const [extension, mime] of [
    ['wasm', 'application/wasm'],
    ['mjs', 'text/javascript'],
  ]) {
    const name = source.match(
      new RegExp('ort-wasm-simd-threaded\\.jsep-[\\w-]+\\.' + extension),
    )?.[0];
    expect(name).toBeTruthy();
    const asset = await request.head(new URL(name!, workerURL).href);
    expect(asset.ok()).toBe(true);
    expect(asset.headers()['content-type']).toContain(mime);
    expect(Number(asset.headers()['content-length'])).toBeGreaterThan(0);
  }
  expect(
    (await request.get(new URL('/assets/missing.js', site).href)).status(),
  ).toBe(404);
  expect((await request.get(new URL('missing.js', site).href)).status()).toBe(
    404,
  );

  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.locator('.fc-timeGridWeek-view')).toBeVisible();
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.locator('.fc-timeGridDay-view')).toBeVisible();
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.locator('.fc-dayGridMonth-view')).toBeVisible();
  await page.getByRole('button', { name: 'Next Month', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page).toHaveURL(site.href);
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Calendar', exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(site.href);
});
