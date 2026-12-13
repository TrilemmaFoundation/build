import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const evidenceDir = join(tmpdir(), 'foundation-build-header-2026-10-31');

const header = (page: Page) => page.locator('header.foundation-header');
const symbolLink = (page: Page) => page.getByRole('link', { name: 'Trilemma Foundation home', exact: true });
const menuPanel = (page: Page) => page.locator('#mobile-navigation');
const openMenu = (page: Page) => page.getByRole('button', { name: 'Open Menu', exact: true });
const closeMenu = (page: Page) => page.getByRole('button', { name: 'Close Menu', exact: true });

/** Accessible name of the focused element, or its tag when it has none. */
const focusedName = (page: Page) => page.evaluate(() => {
  const node = document.activeElement as HTMLElement | null;
  return node?.getAttribute('aria-label') ?? node?.textContent?.trim() ?? node?.tagName ?? '';
});

/** Header geometry: the symbol and every visible header control. */
const headerMetrics = (page: Page) => page.evaluate(() => {
  const root = document.querySelector('header.foundation-header')!;
  const rect = (node: Element) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  };
  const logo = root.querySelector('.foundation-logo')!;
  const controls = [...root.querySelectorAll('a, button, input')]
    .filter(node => node !== logo && node.getClientRects().length > 0 && !node.closest('[inert]'))
    .map(rect);
  return {
    header: rect(root),
    logo: rect(logo),
    image: rect(logo.querySelector('img')!),
    controls,
    shell: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--foundation-shell-height')),
  };
});

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test('Foundation symbol is linked, centered, and clear of header controls', async ({ page }) => {
  await page.goto('/docs/request-for-microproducts');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await mkdir(evidenceDir, { recursive: true });

  await expect(symbolLink(page)).toHaveAttribute('href', 'https://www.trilemma.foundation');
  await expect(symbolLink(page)).not.toHaveAttribute('target', '_blank');
  await expect(symbolLink(page).locator('img')).toHaveAttribute('alt', '');

  const asset = await page.request.get('/foundation/logos/trilemma-foundation-logo-dark.png');
  expect(asset.status()).toBe(200);
  expect(asset.headers()['content-type']).toContain('image/png');
  expect((await asset.body()).subarray(1, 4).toString('ascii')).toBe('PNG');

  for (const width of [320, 390, 768, 1024, 1280, 1536]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(symbolLink(page)).toBeVisible();
    const metrics = await headerMetrics(page);
    expect(Math.abs(metrics.logo.x + metrics.logo.width / 2 - width / 2), `symbol centered at ${width}px`).toBeLessThanOrEqual(1);
    expect(metrics.logo.width).toBeGreaterThanOrEqual(44);
    expect(metrics.logo.height).toBeGreaterThanOrEqual(44);
    for (const control of metrics.controls) {
      expect(overlaps(metrics.logo, control), `symbol overlaps header control at ${width}px`).toBe(false);
    }
    await expect.poll(async () => Math.abs((await headerMetrics(page)).shell - metrics.header.height)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(evidenceDir, `header-${width}-1x.png`) });
  }

  // Doubled control text: the header may grow, but the symbol must stay clear.
  const controlSelector = 'header.foundation-header :is(a,button,input)';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(controlSelector).evaluateAll(nodes => {
    for (const node of nodes) {
      const size = parseFloat(getComputedStyle(node).fontSize);
      (node as HTMLElement).style.setProperty('font-size', `${size * 2}px`, 'important');
    }
  });
  for (const width of [320, 390, 768, 1024, 1536]) {
    await page.setViewportSize({ width, height: 844 });
    const metrics = await headerMetrics(page);
    expect(Math.abs(metrics.logo.x + metrics.logo.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    for (const control of metrics.controls) {
      expect(overlaps(metrics.logo, control), `2x-text symbol overlaps header control at ${width}px`).toBe(false);
    }
    await expect.poll(async () => Math.abs((await headerMetrics(page)).shell - metrics.header.height)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: join(evidenceDir, `header-${width}-2x-text.png`) });
  }
});

test('each route renders one shared header and the tab order follows the header', async ({ page, browserName }) => {
  for (const path of ['/', '/agents', '/docs/request-for-microproducts', '/templates', '/showcase']) {
    await page.goto(path);
    await expect(page.locator('header.foundation-header')).toHaveCount(1);
    await expect(page.locator('.foundation-footer')).toHaveCount(1);
    await expect(symbolLink(page)).toHaveCount(1);
  }

  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto('/agents');
  // Visible header controls in DOM order, which is the tab order.
  const domOrder = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('header.foundation-header a[href], header.foundation-header button, header.foundation-header input')]
    .filter(node => node.getClientRects().length > 0 && !node.closest('[inert]'))
    .map(node => node.getAttribute('aria-label') ?? node.textContent?.trim() ?? node.tagName));
  expect(domOrder).toEqual(['Build Trilemma', 'Humans', 'Agents', 'Trilemma Foundation home', 'Templates', 'Showcase', 'Search']);

  // WebKit on macOS does not tab to links by default, so the key presses run on the other engines.
  if (browserName !== 'webkit') {
    await page.getByRole('link', { name: 'Build Trilemma', exact: true }).focus();
    const order: string[] = [];
    for (let index = 0; index < 6; index++) {
      await page.keyboard.press('Tab');
      order.push(await focusedName(page));
    }
    expect(order).toEqual(['Humans', 'Agents', 'Trilemma Foundation home', 'Templates', 'Showcase', 'Search']);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('link', { name: 'Build Trilemma', exact: true }).focus();
    await page.keyboard.press('Tab');
    expect(await focusedName(page)).toBe('Trilemma Foundation home');
    await page.keyboard.press('Tab');
    expect(await focusedName(page)).toBe('Open Menu');
  }
});

test('mobile menu opens with a focus trap and Escape returns focus to Open Menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/request-for-microproducts');
  await openMenu(page).click();
  await expect(closeMenu(page)).toBeVisible();
  await expect(menuPanel(page)).toHaveAttribute('data-open', 'true');
  await expect(page.getByRole('link', { name: 'Humans', exact: true })).toBeFocused();

  // Focus is trapped: Tab from the last control wraps to Close Menu, and Shift+Tab wraps back.
  const last = menuPanel(page).locator(':is(a[href], button, input):visible').last();
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(closeMenu(page)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(menuPanel(page)).toHaveAttribute('data-open', 'false');
  await expect(openMenu(page)).toBeFocused();
});

test('the desktop row shows from 1280px at 100% text and 1536px at 125%, and the menu replaces it below', async ({ page }) => {
  await page.goto('/docs/request-for-microproducts');
  const header = page.locator('header.foundation-header');
  // The row needs a 70rem bar, so its threshold moves with the root font size.
  for (const [rootFont, width, row] of [
    ['100%', 1024, 'menu'],
    ['100%', 1279, 'menu'],
    ['100%', 1280, 'desktop'],
    ['100%', 1536, 'desktop'],
    ['125%', 1024, 'menu'],
    ['125%', 1279, 'menu'],
    ['125%', 1280, 'menu'],
    ['125%', 1536, 'desktop'],
  ] as const) {
    await page.evaluate(size => { document.documentElement.style.fontSize = size; }, rootFont);
    await page.setViewportSize({ width, height: 844 });
    await expect(header, `row at ${width}px, root font ${rootFont}`).toHaveAttribute('data-row', row);
    if (row === 'menu') {
      await expect(page.locator('.foundation-nav--actions')).toBeHidden();
      await page.getByRole('button', { name: 'Open Menu', exact: true }).click();
      await expect(page.locator('#mobile-navigation .build-search input')).toBeVisible();
      await page.getByRole('button', { name: 'Close Menu', exact: true }).click();
      continue;
    }
    const geometry = await page.evaluate(() => {
      const box = (element: Element) => element.getBoundingClientRect();
      const actions = document.querySelector('.foundation-nav--actions')!;
      const input = document.querySelector('.build-search input')!;
      const logo = box(document.querySelector('.foundation-logo')!);
      const items = [...actions.querySelectorAll('a'), input].map(box);
      return {
        actionsHeight: box(actions).height,
        inputHeight: box(input).height,
        leftmost: Math.min(...items.map(item => item.left)),
        logoRight: logo.right,
      };
    });
    expect(geometry.actionsHeight, `actions on one row at ${width}px, root font ${rootFont}`).toBeLessThanOrEqual(geometry.inputHeight + 8);
    expect(geometry.leftmost, `actions clear the logo at ${width}px, root font ${rootFont}`).toBeGreaterThanOrEqual(geometry.logoRight);
  }
});
