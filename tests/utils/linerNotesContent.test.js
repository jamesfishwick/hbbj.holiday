import fs from 'node:fs';
import path from 'node:path';
import { extractLinerNotes } from '../../utils/linerNotes.mjs';
import { getPostBySlug } from '../../utils/mixes.mjs';

// Reads the real content, unlike the unit tests beside it. A note whose heading
// matches no track is still published, but under "Additional notes", away from
// its track and its play button, so a typo in a heading fails here instead.
const mixesDir = path.join(process.cwd(), 'content/mixes');
const years = fs
  .readdirSync(mixesDir)
  .filter((year) => {
    const file = path.join(mixesDir, year, `${year}.md`);
    return fs.existsSync(file) && /^## Track-by-Track\s*$/m.test(fs.readFileSync(file, 'utf8'));
  })
  .sort();

test('finds the years that carry liner notes', () => {
  expect(years).toEqual(expect.arrayContaining(['2021', '2024', '2025', '2026']));
});

test.each(years)('every %s liner note attaches to a track', async (year) => {
  const { post } = await getPostBySlug(year);
  const notes = extractLinerNotes(post.content, post.playlist);
  expect(notes).not.toBeNull();
  expect(notes.unresolved.map((note) => note.title)).toEqual([]);
});
