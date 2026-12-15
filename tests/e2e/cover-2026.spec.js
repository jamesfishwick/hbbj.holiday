import { expect, test } from '@playwright/test';

test.describe('2026 mix cover', () => {
  test('homepage card shows the 2026 cover', async ({ page }) => {
    await page.goto('/');

    const card = page.locator('a[href="/mix/2026"]');
    await expect(card).toHaveCount(1);

    const img = card.locator('img');
    await expect(img).toBeVisible();

    // The tile uses next/image, so the rendered src is a CDN path built from the
    // static import of content/assets/<year>.jpg.
    const src = await img.getAttribute('src');
    expect(src).toContain('2026');

    // The image must actually decode, not just carry a src attribute.
    const natural = await img.evaluate((el) => ({
      width: el.naturalWidth,
      height: el.naturalHeight,
    }));
    expect(natural.width).toBeGreaterThan(0);
    expect(natural.height).toBeGreaterThan(0);
  });

  test('mix page shows the 2026 cover', async ({ page }) => {
    await page.goto('/mix/2026');

    await expect(page.locator('article h1').first()).toContainText('2026');

    const cover = page.locator('img[alt*="2026"]').first();
    await expect(cover).toBeVisible();

    const natural = await cover.evaluate((el) => ({
      width: el.naturalWidth,
      height: el.naturalHeight,
    }));
    expect(natural.width).toBeGreaterThan(0);
    expect(natural.height).toBeGreaterThan(0);

    // The Spotify embed sits inside the two-column block, which the page only
    // renders when the year has a tracklist.
    const embed = page.locator('iframe[src*="spotify"]');
    await expect(embed).toHaveCount(1);
    await expect(embed).toHaveAttribute(
      'src',
      /open\.spotify\.com\/embed\/playlist\/0y2uhnrLQMU1mzWkAi8hGb/
    );

    // The iframe is lazy-loaded, so it only renders once scrolled into view.
    await embed.scrollIntoViewIfNeeded();
    await expect(embed).toBeVisible();

    // The tracklist comes from the frontmatter and drives the Spotify coverage
    // line, so a populated tracklist has to reach the rendered page.
    await expect(page.getByText('The Durutti Column', { exact: true }).first()).toBeVisible();
  });
});
