/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';

const MIXES_DIR = path.join(process.cwd(), 'content', 'mixes');

// Every year the site publishes, read from the same directory the parser reads.
function publishedYears() {
  return fs
    .readdirSync(MIXES_DIR)
    .filter((name) => fs.statSync(path.join(MIXES_DIR, name)).isDirectory())
    .filter((name) => fs.existsSync(path.join(MIXES_DIR, name, `${name}.md`)))
    .sort();
}

describe('published years carry the files their pages ask for', () => {
  const years = publishedYears();

  test('there is at least one year to check', () => {
    expect(years.length).toBeGreaterThan(0);
  });

  // A year is three things, and each one fails in a way that looks like
  // something else. The homepage does a static require() per year, so a missing
  // asset breaks the build outright. The social preview and the player's
  // Media Session artwork are read at a public/ path instead, and a missing
  // file there is invisible: the page renders, the asset returns 404, and the
  // broken preview only shows up when someone shares the link.
  test.each(publishedYears())('%s has a card asset and a public cover', (year) => {
    expect(fs.existsSync(path.join(process.cwd(), 'content', 'assets', `${year}.jpg`))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'public', year, `${year}.jpg`))).toBe(true);
  });
});
