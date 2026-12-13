import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseSourceFrontmatter } from '../scripts/agentDocsUtils.mjs';
import { flattenPlaybookNodes } from '../scripts/playbookTreeUtils.mjs';
import type { PlaybookTreeNode } from '../src/data/humanPlaybook';

declare global {
  interface Window { fontPolicyViolations: string[] }
}

test('production CSP self-hosts fonts and permits Vercel Analytics', async ({ page }) => {
  const deployment = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const csp = deployment.headers[0].headers.find((header: {key: string; value: string}) => header.key === 'Content-Security-Policy').value;
  expect(csp).toContain("font-src 'self'");
  expect(csp).not.toContain('fonts.googleapis.com');
  expect(csp).not.toContain('fonts.gstatic.com');
  expect(csp).toContain('va.vercel-scripts.com');
  expect(csp).toContain('vitals.vercel-insights.com');
  await page.addInitScript(() => {
    window.fontPolicyViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.fontPolicyViolations.push(event.blockedURI);
    });
  });
  await page.route('http://127.0.0.1:43918/', async route => {
    const response = await route.fetch();
    await route.fulfill({response, headers: {...response.headers(), 'content-security-policy': csp}});
  });
  await page.goto('/');
  const loadedFamilies = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family.toLowerCase());
  });
  expect(loadedFamilies.some(family => family.includes('inter'))).toBe(true);
  expect(loadedFamilies.some(family => family.includes('poppins'))).toBe(true);
  expect(await page.evaluate(() => window.fontPolicyViolations)).toEqual([]);
});

test('author catalog links every registry author to a native profile', async ({ page }) => {
  const authors: {id: string; name: string}[] = JSON.parse(readFileSync('src/data/authors.json', 'utf8'));
  await page.goto('/docs/authors');
  const catalog = page.locator('.theme-doc-markdown ul').first();
  await expect(catalog.getByRole('link')).toHaveCount(authors.length);
  for (const author of authors) {
    const link = catalog.locator(`a[href="/authors/${author.id}"]`);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(author.name);
  }
  await catalog.locator(`a[href="/authors/${authors[0].id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/authors/${authors[0].id}/?$`));
  await expect(page.getByRole('heading', {level: 1, name: authors[0].name, exact: true})).toBeVisible();
});

test('author websites announce a new tab and mirror links are visually distinct', async ({ page }) => {
  await page.goto('/authors/rowan-lindsay');
  const website = page.getByRole('link', {name: 'Visit website (opens in a new tab)', exact: true});
  await expect(website).toBeVisible();
  await expect(website).toHaveAttribute('target', '_blank');
  await expect(website).toHaveAttribute('rel', 'noopener noreferrer');
  for (const width of [390, 1280]) {
    await page.setViewportSize({width, height: 844});
    await page.goto('/agents/playbook/build');
    const canonical = page.locator('.theme-doc-markdown blockquote').first().getByRole('link');
    await expect(canonical).toHaveAttribute('href', '/docs/playbook/build');
    await expect.poll(() => canonical.evaluate((link) => getComputedStyle(link).textDecorationLine)).toContain('underline');
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(result.violations).toEqual([]);
  }
});

test('external Markdown links announce a new tab and preserve safe link handling', async ({ page }) => {
  for (const path of ['/templates', '/contribute']) {
    await page.goto(path);
    const markdown = page.locator('.theme-doc-markdown');
    const external = markdown.locator('a[href^="https://"]');
    expect(await external.count(), `${path} should exercise external Markdown links`).toBeGreaterThan(0);
    for (const link of await external.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /(?:^|\s)noopener(?:\s|$)/);
      await expect(link).toHaveAttribute('rel', /(?:^|\s)noreferrer(?:\s|$)/);
      await expect(link).toHaveAccessibleName(/opens in a new tab/i);
    }
    for (const link of await markdown.locator('a[href^="/"]').all()) {
      await expect(link).not.toHaveAttribute('target', '_blank');
      await expect(link).not.toHaveAccessibleName(/opens in a new tab/i);
    }
  }
});

test('Quality-First titles, subtitles, and sidebar labels agree across human and mirror pages', async ({ page }) => {
  const source = parseSourceFrontmatter(readFileSync('docs/human/playbook/frame/quality-first.md', 'utf8')) as {title: string; description: string; sidebar_label?: string};
  const tree = JSON.parse(readFileSync('src/data/humanPlaybook.data.json', 'utf8'));
  const node = (flattenPlaybookNodes(tree) as PlaybookTreeNode[]).find((entry) => entry.docId === 'playbook/frame/quality-first')!;
  const label = source.sidebar_label ?? node.sidebarLabel ?? source.title;
  const humanPath = node.to!;
  const mirrorPath = humanPath.replace(/^\/docs/, '/agents');
  await page.emulateMedia({reducedMotion: 'reduce'});
  for (const width of [390, 1280]) {
    await page.setViewportSize({width, height: 844});
    for (const path of [humanPath, mirrorPath]) {
      await page.goto(path);
      await expect(page.getByRole('heading', {level: 1})).toHaveCount(1);
      await expect(page.getByRole('heading', {level: 1, name: source.title, exact: true})).toBeVisible();
      const subtitle = page.locator('.theme-doc-markdown header p');
      if (path === humanPath) {
        await expect(subtitle).toHaveText(source.description);
      } else {
        await expect(subtitle).toHaveCount(0);
      }
      if (width < 997) {
        await page.getByRole('button', {name: 'Open Menu', exact: true}).click();
        await page.getByRole('button', { name: 'Pages', exact: true }).click();
      }
      const sidebar = page.locator(width < 997 ? '#mobile-navigation' : '.theme-doc-sidebar-container');
      const link = sidebar.locator(`a[href="${path}"]`);
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(label);
      await expect(link).toBeVisible();
      if (width < 997) await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const accessibility = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
    }
  }
});

const families = ['/', '/docs/request-for-microproducts', '/agents', '/agents/request-for-microproducts', '/templates', '/archetypes', '/standards', '/contribute', '/showcase', '/authors/matt-faltyn', '/search?q=data', '/404'];

async function expectNoTargetPageHighlights(page: Page): Promise<void> {
  // Mark.js paints after a macrotask when highlightSearchTermsOnTargetPage is on.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await expect(page.locator('.theme-doc-markdown mark')).toHaveCount(0);
}

async function expectMarksMatchSurroundingText(root: Locator): Promise<void> {
  const marks = root.locator('mark');
  const count = await marks.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++) {
    const mark = marks.nth(index);
    await expect(mark).toHaveCSS('text-decoration-line', 'none');
    const colors = await mark.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        color: style.color,
        parent: getComputedStyle(el.parentElement!).color,
        background: style.backgroundColor,
      };
    });
    expect(colors.color).toBe(colors.parent);
    expect(colors.background === 'rgba(0, 0, 0, 0)' || colors.background === 'transparent').toBe(true);
  }
}

for (const width of [320, 390, 768, 1023, 1024, 1280, 1536]) {
  test(`page families reflow at ${width}px`, async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium' && ![390, 1280].includes(width));
    for (const path of families) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if ([390, 1280].includes(width)) await page.screenshot({ path: info.outputPath(`${path.replace(/[^a-z0-9]/gi, '_') || 'home'}.png`) });
    }
  });
}

const tablePages = ['/showcase', '/templates', '/archetypes', '/standards/folder-contract', '/docs/playbook/frame/modern-data-stack'];

function brokenLetterWords(tables: Element[]): string[] {
  const broken: string[] = [];
  for (const table of tables) {
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent ?? '';
      const wordRe = /[A-Za-z]{4,}/g;
      let match: RegExpExecArray | null;
      while ((match = wordRe.exec(text))) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if ([...range.getClientRects()].filter((rect) => rect.height > 0).length > 1) broken.push(match[0]);
      }
    }
  }
  return broken;
}

test('markdown tables keep letter-only words intact', async ({ page }) => {
  for (const path of tablePages) {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator('.theme-doc-markdown table').evaluateAll(brokenLetterWords), `${path} at ${width}px`).toEqual([]);
    }
  }
});

const showcaseProducts: {name: string; slug: string; availability: string; repo: string; action?: [string, string]}[] = [
  {name: 'TitanSkies', slug: 'titanskies', availability: 'Live app', repo: 'titanskies', action: ['Live app', 'https://www.titanskies.com/']},
  {name: 'HyperOptions', slug: 'hyperoptions', availability: 'Local workstation', repo: 'hyperoptions'},
  {name: 'TravelCanary', slug: 'travelcanary', availability: 'Beta · live app', repo: 'travelcanary', action: ['Live app', 'https://travelcanary.org/']},
  {name: 'HouseHunter', slug: 'househunter', availability: 'Alpha · source only', repo: 'househunter'},
  {name: 'RockyRoad', slug: 'rockyroad', availability: 'Alpha · source only', repo: 'rockyroad'},
  {name: 'StackingSats', slug: 'stackingsats', availability: 'Archived', repo: 'stacksats', action: ['Archive', 'https://stackingsats.org/']},
];

test('showcase preserves catalog order, availability, and safe destinations', async ({ page }) => {
  await page.goto('/showcase');
  const table = page.locator('.theme-doc-markdown table');
  await expect(table.locator('th')).toHaveText(['Name', 'Description', 'Availability', 'Links']);
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(showcaseProducts.length);
  await expect(rows.locator('td:first-child')).toHaveText(showcaseProducts.map(({name}) => name));
  for (const [index, product] of showcaseProducts.entries()) {
    const row = rows.nth(index);
    const cells = row.locator('td');
    await expect(cells).toHaveCount(4);
    await expect(cells.nth(1)).not.toHaveText(/^\s*$/);
    await expect(cells.nth(2)).toHaveText(product.availability);
    await expect(cells.nth(0).getByRole('link')).toHaveAttribute('href', `https://data.trilemma.foundation/apps/${product.slug}`);
    const actions = cells.nth(3).getByRole('link');
    await expect(actions).toHaveText(product.action ? [product.action[0], 'Source'] : ['Source']);
    if (product.action) await expect(actions.first()).toHaveAttribute('href', product.action[1]);
    await expect(actions.last()).toHaveAttribute('href', `https://github.com/hypertrial/${product.repo}`);
    for (const link of await row.getByRole('link').all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /(?:^|\s)noopener(?:\s|$)/);
      await expect(link).toHaveAttribute('rel', /(?:^|\s)noreferrer(?:\s|$)/);
      await expect(link).toHaveAccessibleName(new RegExp(product.name));
      await expect(link).toHaveAccessibleName(/opens in a new tab/i);
    }
  }
  await expect(page.locator('.theme-doc-markdown')).not.toContainText(/OddsFox|HonestRoles|SurgRisk/);

  const response = await page.request.get('/llms-full.txt');
  expect(response.ok()).toBe(true);
  const llms = await response.text();
  const showcase = llms.match(/\(docs\/showcase\/microproducts\.md\) =====\n([\s\S]*?)(?=\n\n=====|$)/)?.[1];
  expect(showcase).toBeDefined();
  for (const {name, slug} of showcaseProducts) {
    expect(showcase).toContain(name);
    expect(showcase).toContain(`https://data.trilemma.foundation/apps/${slug}`);
  }
  expect(showcase).not.toMatch(/OddsFox|HonestRoles|SurgRisk/);
});

test('showcase table keeps names, availability, and actions readable', async ({ page }) => {
  const table = page.locator('.theme-doc-markdown table');
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1536]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/showcase');
    await expect(page.locator('h1')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const layout = await table.evaluate((el) => {
      const rows = [...(el as HTMLTableElement).rows];
      const availability = rows[0]?.cells[2];
      const range = document.createRange();
      if (availability) range.selectNodeContents(availability);
      return {
        scrolls: el.scrollWidth > el.clientWidth + 1,
        availabilityLines: availability ? range.getClientRects().length : 0,
        overflowX: getComputedStyle(el).overflowX,
      };
    });
    expect(layout.availabilityLines).toBe(1);
    expect(layout.overflowX).toBe('auto');
    if (width < 768) expect(layout.scrolls).toBe(true);
    expect(await table.evaluateAll(brokenLetterWords), `showcase at ${width}px`).toEqual([]);
  }
});

test('showcase links remain reachable with visible keyboard focus inside the scrolling table', async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/showcase');
  const links = page.locator('.theme-doc-markdown table').getByRole('link');
  await links.first().focus();
  for (let index = 1; index < await links.count(); index++) {
    await page.keyboard.press('Tab');
    const link = links.nth(index);
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ratio: 1});
    const outline = await link.evaluate((el) => {
      const style = getComputedStyle(el);
      return {width: parseFloat(style.outlineWidth), style: style.outlineStyle};
    });
    expect(outline.width).toBeGreaterThan(0);
    expect(outline.style).not.toBe('none');
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('primary hero button fills gold on hover and the main routes pass axe', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  const primary = page.locator('.bt-hero-button--primary');
  await primary.hover();
  await expect(primary).toHaveCSS('color', 'rgb(21, 1, 166)');
  await expect(primary).toHaveCSS('background-color', 'rgb(212, 166, 69)');
  for (const path of ['/', '/docs/request-for-microproducts', '/templates', '/agents', '/showcase', '/search?q=data', '/docs/playbook/frame/modern-data-stack']) {
    await page.goto(path);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
  }
});


test('page navigation isolates content and restores focus', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/request-for-microproducts');
  const panel = page.locator('#mobile-navigation');
  const open = page.getByRole('button', { name: 'Open Menu', exact: true });
  await open.click();
  await expect(panel).toHaveAttribute('data-open', 'true');
  await expect(page.getByRole('link', { name: 'Humans', exact: true })).toBeFocused();
  await page.screenshot({path: info.outputPath('menu-open.png')});
  await expect(page.locator('.main-wrapper')).toHaveJSProperty('inert', true);
  await expect(page.locator('.foundation-footer')).toHaveJSProperty('inert', true);
  await page.getByRole('button', { name: 'Pages', exact: true }).click();
  const sidebarLink = panel.locator('a[href="/docs/playbook/frame"]').first();
  await expect(sidebarLink).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveAttribute('data-open', 'false');
  await expect(panel).toHaveJSProperty('inert', true);
  await expect(page.locator('.main-wrapper')).toHaveJSProperty('inert', false);
  await expect(page.locator('.foundation-footer')).toHaveJSProperty('inert', false);
  await expect(open).toBeFocused();
});

test('page navigation keyboard transitions focus the new main content', async ({ page }, info) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/docs/request-for-microproducts');
  await page.getByRole('button', {name: 'Open Menu', exact: true}).press('Enter');
  await page.getByRole('button', { name: 'Pages', exact: true }).press('Enter');
  const panel = page.locator('#mobile-navigation');
  const destination = panel.locator('a[href="/docs/playbook/frame"]').first();
  await expect(destination).toBeVisible();
  await destination.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/docs\/playbook\/frame\/?$/);
  await expect(panel).toHaveAttribute('data-open', 'false');
  await expect(page.locator('main')).toBeFocused();
  await page.screenshot({path: info.outputPath('route-focused.png')});
  await expect(page.locator('.main-wrapper')).toHaveJSProperty('inert', false);
});

test('a same-page menu link does not move focus on a later route change', async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/agents');
  const panel = page.locator('#mobile-navigation');
  const humans = page.getByRole('link', {name: 'Humans', exact: true});
  // Leaving /agents is a real route change, so focus moves to main.
  await page.getByRole('button', {name: 'Open Menu', exact: true}).click();
  await humans.click();
  await expect(page).toHaveURL(/\/docs\/request-for-microproducts\/?$/);
  await expect(page.locator('main')).toBeFocused();
  // Clicking the page already shown is not a route change, so it must not arm the focus move.
  await page.getByRole('button', {name: 'Open Menu', exact: true}).click();
  await humans.click();
  if (await panel.getAttribute('data-open') === 'true') await page.keyboard.press('Escape');
  await expect(panel).toHaveAttribute('data-open', 'false');
  // Back to /agents is a route change that did not start from the menu: focus stays put.
  await page.goBack();
  await expect(page).toHaveURL(/\/agents\/?$/);
  await page.waitForTimeout(300);
  await expect(page.locator('main')).not.toBeFocused();
});

test('anchors and previous/next links work with the local header', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/docs/request-for-microproducts');
  const anchor = page.locator('.table-of-contents a').last();
  await anchor.click();
  const top = await page.evaluate(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.getBoundingClientRect().top);
  const header = await page.locator('header.foundation-header').boundingBox();
  expect(top).toBeGreaterThanOrEqual((header?.height ?? 0) - 1);
  const next = page.locator('.pagination-nav a').last();
  const href = await next.getAttribute('href');
  await next.click();
  await expect(page).toHaveURL(new RegExp(href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/?$'));
});

test('search results can be selected with the keyboard', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await search.fill('microproduct');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(/43918\/$/);
  await expect(page).not.toHaveURL(/[?&]_highlight=/);
  await expect(page.locator('h1')).toBeVisible();
  await expectNoTargetPageHighlights(page);
});

test('HouseHunter is discoverable through local search on the Showcase', async ({ page }) => {
  await page.goto('/search?q=HouseHunter');
  const result = page.locator('section article h2 a').filter({hasText: 'Microproducts Showcase'});
  await expect(result).toHaveCount(1);
  await expect(result).toHaveAttribute('href', /\/showcase\/?$/);
  await result.click();
  await expect(page).toHaveURL(/\/showcase\/?$/);
  await expect(page.locator('.theme-doc-markdown table')).toContainText('HouseHunter');
});

function expectNotArchetypePath(href: string): void {
  expect(new URL(href, 'http://127.0.0.1').pathname).not.toMatch(/^\/archetypes(?:\/|$)/);
}

test('search omits archetype pages', async ({ page }) => {
  const indexResponse = await page.request.get('/search-index.json');
  expect(indexResponse.ok()).toBeTruthy();
  const indexedUrls: string[] = [];
  JSON.stringify(await indexResponse.json(), (key, value) => {
    if (key === 'u' && typeof value === 'string') indexedUrls.push(value);
    return value;
  });
  expect(indexedUrls.length).toBeGreaterThan(0);
  for (const url of indexedUrls) expectNotArchetypePath(url);

  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  // Token exists only on /archetypes/forecasting-product. Suggestions have no hrefs.
  await search.fill('visualized');
  const dropdown = page.locator('[class*="dropdownMenu"]');
  await expect(dropdown).toBeVisible();
  await expect(dropdown.getByText('No results')).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(0);

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Search', exact: true }).fill('archetype');
  await expect(page.getByRole('option').first()).toBeVisible();
  await expect(page.getByRole('option').filter({ hasText: /^Archetype(?::| catalog)/ })).toHaveCount(0);
  await expectMarksMatchSurroundingText(page.locator('.build-search [class*="dropdownMenu"]'));

  await page.goto('/search?q=visualized');
  await expect(page.getByText(/no documents were found/i)).toBeVisible();
  await expect(page.locator('section article')).toHaveCount(0);

  await page.goto('/search?q=archetype');
  await expect(page.getByText(/documents? found/i)).toBeVisible();
  const resultLinks = page.locator('section article h2 a');
  const hrefs = await resultLinks.evaluateAll((anchors) =>
    anchors.map((anchor) => (anchor as HTMLAnchorElement).href),
  );
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) expectNotArchetypePath(href);
  await expectMarksMatchSurroundingText(page.locator('article').first());

  for (const path of ['/archetypes', '/archetypes/forecasting-product']) {
    const response = await page.goto(path);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('h1')).toBeVisible();
  }
});

test('search clicks omit highlight params and leftover highlights stay unmarked', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await search.fill('microproduct');
  const suggestion = page.getByRole('option').first();
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page).not.toHaveURL(/43918\/$/);
  await expect(page).not.toHaveURL(/[?&]_highlight=/);
  await expect(page.locator('h1')).toBeVisible();
  await expectNoTargetPageHighlights(page);

  await page.goto('/search?q=microproduct');
  await expect(page.getByText(/documents? found/i)).toBeVisible();
  const results = page.locator('section article h2 a');
  await expect(results.first()).toBeVisible();
  const count = await results.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++) {
    await expect(results.nth(index)).not.toHaveAttribute('href', /[?&]_highlight=/);
  }
  await results.first().click();
  await expect(page).not.toHaveURL(/\/search(\?|$)/);
  await expect(page).not.toHaveURL(/[?&]_highlight=/);
  await expect(page.locator('h1')).toBeVisible();
  await expectNoTargetPageHighlights(page);

  await page.goto('/docs/request-for-microproducts?_highlight=f');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page).toHaveURL(/[?&]_highlight=f/);
  await expectNoTargetPageHighlights(page);
});

test('200% text reflows and reduced motion disables decorative movement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/docs/request-for-microproducts', '/templates', '/showcase', '/search?q=data', '/docs/playbook/frame/modern-data-stack']) {
    await page.goto(path);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('h1')).toBeVisible();
  }
});

test('code copy announces success and recovers from denied clipboard access', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/docs/playbook/frame/modern-data-stack');
  const code = page.locator('pre').first();
  await code.hover();
  const copy = page.getByRole('button', { name: 'Copy code to clipboard', exact: true }).first();
  await copy.click();
  await expect(page.getByRole('status').filter({ hasText: 'Code copied to clipboard.' })).toBeVisible();
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe((await code.locator(".token-line").allTextContents()).join("\n"));
  await page.evaluate(() => { Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async () => { throw new Error('Synthetic denial'); } }); });
  await copy.click();
  await expect(page.getByRole('button', { name: 'Try copying code again' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Copy failed.' })).toBeVisible();
});


test('search selection is readable and every suggestion remains reachable on short screens', async ({ page }, info) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1024, height: 600 }, { width: 1280, height: 600 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/docs/request-for-microproducts');
    // The search is in the desktop row only while the row shows (1280px at 100% text); otherwise it is in the menu panel.
    const header = page.locator('header.foundation-header');
    await expect(header).toHaveAttribute('data-row', /^(desktop|menu)$/);
    const inRow = (await header.getAttribute('data-row')) === 'desktop';
    if (!inRow) await page.getByRole('button', { name: 'Open Menu', exact: true }).click();
    const search = page.getByRole('textbox', { name: 'Search', exact: true });
    await expect(search).toHaveCSS('border-color', 'rgb(87, 96, 117)');
    await search.fill('data');
    const suggestions = page.getByRole('option');
    await expect(suggestions.first()).toBeVisible();
    const selected = page.locator('[class*="suggestion"][class*="cursor"]');
    await expect(selected).toHaveCSS('color', 'rgb(16, 21, 33)');
    await expect(selected).toHaveCSS('background-color', 'rgb(246, 245, 240)');
    await expect(selected).toHaveCSS('text-decoration-line', 'underline');
    const dropdown = page.locator('[class*="dropdownMenu"]');
    // In the menu panel the results scroll inside the panel, so only their top must be on screen;
    // the keyboard loop below still brings every suggestion into view.
    if (inRow) await expect(dropdown).toBeInViewport({ ratio: 1 });
    else await expect(dropdown).toBeInViewport();
    const result = await new AxeBuilder({ page }).withTags(['wcag2aa']).analyze();
    expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
    for (let index = 1; index < await suggestions.count(); index++) await page.keyboard.press('ArrowDown');
    await expect(selected).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath(`search-${viewport.width}.png`) });
    await page.keyboard.press('Escape');
    await expect(dropdown).toBeHidden();
    // Escape closes the results only: the shared menu stays open and the input keeps focus.
    if (!inRow) await expect(page.locator('#mobile-navigation')).toHaveAttribute('data-open', 'true');
    await expect(page.locator('.build-search input')).toBeFocused();
    await page.keyboard.type(' licensing');
    await expect(dropdown).toBeVisible();
    await expect(page.getByRole('option').first()).toBeVisible();
    if (!inRow) {
      // The results are open again: the first Escape closes them and the menu stays open.
      await page.keyboard.press('Escape');
      await expect(dropdown).toBeHidden();
      await expect(page.locator('#mobile-navigation')).toHaveAttribute('data-open', 'true');
      // With the results closed, Escape closes the menu and returns focus to Open Menu.
      await page.keyboard.press('Escape');
      await expect(page.locator('#mobile-navigation')).toHaveAttribute('data-open', 'false');
      await expect(page.getByRole('button', { name: 'Open Menu', exact: true })).toBeFocused();
    }
  }
});




test('only local navigation is rendered and offsets track the actual header height', async ({ page }) => {
  const labels = (selector: string) => page.locator(selector).evaluateAll(nodes => nodes.map(node => node.textContent?.trim()));
  for (const path of ['/', '/docs/request-for-microproducts']) {
    for (const width of [320, 390, 768, 996, 997, 1023, 1024, 1279, 1280, 1536]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path);
      const header = page.locator('header.foundation-header');
      await expect(header).toBeVisible();
      await expect(header).toHaveAttribute('data-row', /^(desktop|menu)$/);
      await expect(page.locator('.foundation-header-bar')).toHaveCount(1);
      await expect(header).not.toContainText(/Mentorship|Manifesto|Projects|Tournaments|Catalog|Playbook/);
      expect(await labels('.foundation-header .foundation-nav--primary a')).toEqual(['Humans', 'Agents']);
      expect(await labels('.foundation-header .foundation-nav--actions > a')).toEqual(['Templates', 'Showcase']);
      // Direct children only: the docs Pages list (local navigation) sits in the panel below 997px too.
      expect(await labels('#mobile-navigation .foundation-mobile-list > a')).toEqual(['Humans', 'Agents', 'Templates', 'Showcase']);
      const box = await header.boundingBox();
      expect(box!.y).toBe(0);
      if (await header.getAttribute('data-row') === 'desktop') {
        await expect(page.getByRole('button', { name: 'Open Menu', exact: true })).toBeHidden();
      } else {
        await expect(page.getByRole('button', { name: 'Open Menu', exact: true })).toBeVisible();
      }
      await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--foundation-shell-height')))).toBeCloseTo(box!.height, 0);
      await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ifm-navbar-height')))).toBeCloseTo(box!.height, 0);
      await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>('.navbar')!.clientHeight)).toBeCloseTo(box!.height, 0);
      for (const link of await header.locator('.foundation-site-name:visible, .foundation-nav-link:visible, .foundation-cta:visible, .foundation-logo:visible, .foundation-menu-button:visible').all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
    }
  }
});

test('running-text links are underlined and navigation links are not', async ({ page }) => {
  await page.goto('/docs/request-for-microproducts');
  await expect(page.locator('.theme-doc-markdown a').first()).toHaveCSS('text-decoration-line', 'underline');
  await expect(page.locator('.foundation-nav--primary a', { hasText: 'Agents' })).toHaveCSS('text-decoration-line', 'none');
});

test('one gold fill per view: the home primary action only', async ({ page }) => {
  const goldFills = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
    .filter((el) => getComputedStyle(el).backgroundColor === 'rgb(227, 182, 86)')
    .map((el) => el.textContent?.trim()));
  await page.goto('/');
  expect(await goldFills()).toEqual(['Humans']);
  await page.goto('/docs/request-for-microproducts');
  expect(await goldFills()).toEqual([]);
});

test('focus rings are a 2px outline in the focus colour, gold on the dark hero', async ({ page }) => {
  await page.goto('/');
  const agents = page.locator('.bt-hero-button--agents');
  await page.keyboard.press('Tab');
  await page.locator('.bt-hero-button--primary').focus();
  await page.keyboard.press('Tab');
  await expect(agents).toBeFocused();
  await expect(agents).toHaveCSS('outline-width', '2px');
  await expect(agents).toHaveCSS('outline-color', 'rgb(227, 182, 86)');
});

test('code copy button is visible at rest', async ({ page }) => {
  await page.goto('/docs/playbook/frame/modern-data-stack');
  const copy = page.locator('.theme-code-block .code-copy-button').first();
  await copy.scrollIntoViewIfNeeded();
  await expect(copy).toHaveCSS('opacity', '1');
});

test('tables use hairline row rules with no vertical lines or cell grid', async ({ page }) => {
  await page.goto('/templates');
  const cell = page.locator('.theme-doc-markdown table tbody td').first();
  await expect(cell).toHaveCSS('border-left-width', '0px');
  await expect(cell).toHaveCSS('border-right-width', '0px');
  await expect(cell).toHaveCSS('border-bottom-width', '1px');
  await expect(page.locator('.theme-doc-markdown table thead tr')).toHaveCSS('border-bottom-width', '1px');
});

test('the current table of contents entry is ink with a 2px underline', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/docs/request-for-microproducts');
  const active = page.locator('.table-of-contents__link--active').first();
  await expect(active).toBeVisible();
  await expect(active).toHaveCSS('color', 'rgb(16, 21, 33)');
  await expect(active).toHaveCSS('text-decoration-line', 'underline');
  await expect(active).toHaveCSS('text-decoration-thickness', '2px');
});

test('phone navigation targets are at least 44px tall', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/request-for-microproducts');
  await page.getByRole('button', { name: 'Open Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Pages', exact: true }).click();
  const links = page.locator('.build-pages .menu__link');
  expect(await links.count()).toBeGreaterThan(0);
  for (const link of await links.all()) {
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});
