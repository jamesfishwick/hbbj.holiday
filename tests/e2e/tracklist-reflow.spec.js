import { expect, test } from '@playwright/test';

/**
 * The unit suite bans clipping by class name on the artist text. That cannot see
 * clipping imposed by an ancestor, and jsdom measures no layout at all, so this is
 * the only place the property can actually be held.
 *
 * The defect this exists to catch: a width floor on the artist (the tracklist once
 * carried a 9rem min-width) overruns its grid track at 320px, and an ancestor cuts
 * the name with no ellipsis and no other indication. That is loss of content at
 * 320 CSS px, which SC 1.4.10 Reflow forbids.
 *
 * A mix with a "## Track-by-Track" section renders each track as a liner-note row,
 * so the row's content box is the boundary the name has to stay inside.
 */

const REFLOW_WIDTH = 320;

// The dev server and Netlify both serve this extensionless. A locally served static
// export does not, so the path is overridable to keep the test runnable against
// `out/` without a rewrite layer. The default year has some of the longest artist
// credits on the site.
const MIX_PATH = process.env.MIX_PATH || '/mix/2012';

test.describe('tracklist reflow', () => {
  test('no artist name is clipped by its row at 320px', async ({ page }) => {
    await page.setViewportSize({ width: REFLOW_WIDTH, height: 844 });
    await page.goto(MIX_PATH);
    await page.waitForSelector('ol[role="list"] li[id^="track-note-"]');

    const result = await page.evaluate(() => {
      const rows = document.querySelectorAll('ol[role="list"] li[id^="track-note-"]');
      const overflowing = [];
      for (const row of rows) {
        const style = getComputedStyle(row);
        const box = row.getBoundingClientRect();
        const clipRight =
          box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        const artist = row.querySelector('h3 + p');
        if (!artist) continue;
        // Range over the text, because the element's own box can sit inside the row
        // while the glyphs it renders do not.
        const range = document.createRange();
        range.selectNodeContents(artist);
        const overflowPx = range.getBoundingClientRect().right - clipRight;
        if (overflowPx > 0) {
          overflowing.push({ text: artist.textContent, overflowPx: Math.round(overflowPx) });
        }
      }

      return {
        rows: rows.length,
        overflowing,
        horizontalScroll: document.documentElement.scrollWidth > window.innerWidth,
      };
    });

    expect(result.rows).toBeGreaterThan(0);
    expect(result.overflowing).toEqual([]);
    expect(result.horizontalScroll).toBe(false);
  });
});
