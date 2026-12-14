import { expect, test } from '@playwright/test';

/**
 * The unit suite bans clipping by class name on the artist span. That cannot see
 * clipping imposed by an ancestor, and jsdom measures no layout at all, so this is
 * the only place the property can actually be held.
 *
 * The defect this exists to catch: the artist carried a 9rem min-width, which is a
 * floor that cannot shrink. At 320px the grid track is 120px, so the box overran it
 * and the card's own overflow-hidden cut the name with no ellipsis and no other
 * indication. That is loss of content at 320 CSS px, which SC 1.4.10 Reflow forbids.
 */

const REFLOW_WIDTH = 320;

// The dev server and Netlify both serve this extensionless. A locally served static
// export does not, so the path is overridable to keep the test runnable against
// `out/` without a rewrite layer.
const MIX_PATH = process.env.MIX_PATH || '/mix/2013';

test.describe('tracklist reflow', () => {
  test('no artist name is clipped by the card at 320px', async ({ page }) => {
    await page.setViewportSize({ width: REFLOW_WIDTH, height: 844 });
    await page.goto(MIX_PATH);
    await page.waitForSelector('ol[role="list"] li');

    const result = await page.evaluate(() => {
      const list = document.querySelector('ol[role="list"]');
      const card = list.closest('div.relative.overflow-hidden');
      const style = getComputedStyle(card);
      const box = card.getBoundingClientRect();
      // The padding box is where overflow-hidden actually cuts.
      const clipRight =
        box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);

      const overflowing = [];
      for (const li of list.querySelectorAll('li')) {
        const styled = li.querySelector('button') ?? li;
        const artist = styled.querySelector('span > span > span');
        if (!artist) continue;
        // Range over the text, because the span's own box can sit inside the card
        // while the glyphs it renders do not.
        const range = document.createRange();
        range.selectNodeContents(artist);
        const overflowPx = range.getBoundingClientRect().right - clipRight;
        if (overflowPx > 0) {
          overflowing.push({ text: artist.textContent, overflowPx: Math.round(overflowPx) });
        }
      }

      return {
        rows: list.querySelectorAll('li').length,
        overflowing,
        horizontalScroll: document.documentElement.scrollWidth > window.innerWidth,
      };
    });

    expect(result.rows).toBeGreaterThan(0);
    expect(result.overflowing).toEqual([]);
    expect(result.horizontalScroll).toBe(false);
  });
});
