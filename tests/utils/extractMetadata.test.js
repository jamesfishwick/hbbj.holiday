/**
 * @jest-environment node
 */
import { extractMetadata, MAX_BADGES, truncateDescription } from '../../utils/extractMetadata.js';

// A description dense enough to produce more candidates than the cap allows.
// 2023's real description produces 25, so the cap is the common path, not an edge.
const DENSE = [
  'Rare rockabilly pressed 250 times and a private press funk 45.',
  'Space-age exotica, surf, garage rock, doo-wop and lounge.',
  'Remastered gospel, a country cover, girl group soul and R&B.',
  'Electro, disco, punk, psych, reggae, calypso and bluegrass.',
  'A novelty instrumental, a live version and a demo.',
].join(' ');

describe('extractMetadata', () => {
  test('returns at most MAX_BADGES badges', () => {
    const badges = extractMetadata(DENSE, DENSE);

    expect(badges.length).toBeLessThanOrEqual(MAX_BADGES);
    expect(MAX_BADGES).toBe(6);
  });

  test('the dense fixture really does exceed the cap', () => {
    // Without this the cap assertion above could pass on a fixture that never
    // reaches the limit, which is how the old three-track test went vacuous.
    const uncapped = extractMetadata(DENSE, DENSE);
    expect(uncapped).toHaveLength(MAX_BADGES);
  });

  test('is deterministic, because a differing server and client render is a hydration mismatch', () => {
    expect(extractMetadata(DENSE, DENSE)).toEqual(extractMetadata(DENSE, DENSE));
  });

  test('editing the description does not reshuffle unrelated badges', () => {
    // The cap used to be applied by a shuffle seeded on description.length, so
    // appending one character replaced the whole visible set.
    const before = extractMetadata(DENSE, DENSE);
    const after = extractMetadata(`${DENSE}.`, `${DENSE}.`);

    expect(after).toEqual(before);
  });

  test('extracts a pressing count from the description', () => {
    expect(extractMetadata('Rockabilly so rare only 600 copies exist.')).toContain('600 COPIES');
  });

  test('extracts a track length only once it qualifies as an epic', () => {
    // createBadge returns null below six minutes, which is the branch that
    // distinguishes "a pattern matched" from "a pattern produced a badge".
    expect(extractMetadata('A 7-min Southern Gothic lament.')).toContain('7-MIN EPIC');
    expect(extractMetadata('A 3-min single.')).not.toContain('3-MIN EPIC');
  });

  test('returns an empty list for a missing description', () => {
    expect(extractMetadata('', '')).toEqual([]);
    expect(extractMetadata(undefined)).toEqual([]);
  });

  test('truncateDescription cuts on a word boundary and marks the cut', () => {
    const source = 'one two three four five six seven';
    const out = truncateDescription(source, 12);

    expect(out.endsWith('...')).toBe(true);

    // The kept text is a whole-word prefix: the source continues with a space,
    // so no word was cut in half.
    const kept = out.slice(0, -3);
    expect(source.startsWith(kept)).toBe(true);
    expect(source[kept.length]).toBe(' ');
  });

  test('truncateDescription leaves a short description alone', () => {
    expect(truncateDescription('short enough', 100)).toBe('short enough');
  });
});
