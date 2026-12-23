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
    const badges = extractMetadata(DENSE);

    expect(badges.length).toBeLessThanOrEqual(MAX_BADGES);
    expect(MAX_BADGES).toBe(10);
  });

  test('the dense fixture really does exceed the cap', () => {
    // Without this the cap assertion above could pass on a fixture that never
    // reaches the limit, which is how the old three-track test went vacuous.
    const uncapped = extractMetadata(DENSE);
    expect(uncapped).toHaveLength(MAX_BADGES);
  });

  test('is deterministic, because a differing server and client render is a hydration mismatch', () => {
    expect(extractMetadata(DENSE)).toEqual(extractMetadata(DENSE));
  });

  test('editing the description does not reshuffle unrelated badges', () => {
    // The cap used to be applied by a shuffle seeded on description.length, so
    // appending one character replaced the whole visible set.
    const before = extractMetadata(DENSE);
    const after = extractMetadata(`${DENSE}.`);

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
    expect(extractMetadata('')).toEqual([]);
    expect(extractMetadata(undefined)).toEqual([]);
  });

  test('derived genres show on a year whose description is bare', () => {
    // Eleven years have a description of "HBBJ 2006" and nothing to scrape, so
    // without the derived list they carry no badges at all.
    expect(extractMetadata('HBBJ 2006', ['GOSPEL', 'DOO-WOP'])).toEqual(['GOSPEL', 'DOO-WOP']);
  });

  test('derived genres show even when there is no description', () => {
    expect(extractMetadata('', ['SURF'])).toEqual(['SURF']);
    expect(extractMetadata(undefined, ['SURF'])).toEqual(['SURF']);
  });

  test('a word somebody wrote outranks one derived from the tracklist', () => {
    const out = extractMetadata('A punk Christmas', ['GOSPEL']);

    expect(out[0]).toBe('PUNK');
    expect(out).toContain('GOSPEL');
  });

  test('a genre found in both places appears once', () => {
    const out = extractMetadata('A punk Christmas', ['PUNK', 'SURF']);

    expect(out.filter((b) => b === 'PUNK')).toHaveLength(1);
    expect(out).toContain('SURF');
  });

  test('derived genres cannot push the card past the cap', () => {
    const derived = [
      'GOSPEL',
      'SOUL',
      'FUNK',
      'BLUES',
      'JAZZ',
      'SURF',
      'FOLK',
      'COUNTRY',
      'REGGAE',
      'DISCO',
    ];
    const out = extractMetadata('A punk and indie Christmas', derived);

    expect(out).toHaveLength(MAX_BADGES);
    // The authored pair survives the truncation that drops the derived tail.
    expect(out).toContain('PUNK');
    expect(out).toContain('INDIE');
  });

  test('a null or non-array derived list is ignored', () => {
    // A bare `genres:` in frontmatter parses to null.
    expect(extractMetadata('HBBJ 2006', null)).toEqual([]);
    expect(extractMetadata('A punk Christmas', null)).toEqual(extractMetadata('A punk Christmas'));
    expect(extractMetadata('A punk Christmas', 'GOSPEL')).toEqual(
      extractMetadata('A punk Christmas')
    );
  });

  test('passing no derived list behaves as before', () => {
    expect(extractMetadata('A punk Christmas')).toEqual(extractMetadata('A punk Christmas', []));
  });

  test('a keyword must be a whole word', () => {
    // Each of these came from real liner notes as a substring match.
    expect(extractMetadata('Recorded just after "Jailhouse Rock".')).not.toContain('HOUSE');
    expect(extractMetadata('Released while he was alive.')).not.toContain('LIVE');
    expect(extractMetadata('This take surfaced in 1998.')).not.toContain('SURF');
    expect(extractMetadata('He rarely played it.')).not.toContain('RARE');
  });

  test('a whole-word keyword still matches its plural and hyphenated forms', () => {
    expect(extractMetadata('Two synths and a drum machine.')).toContain('SYNTHS');
    expect(extractMetadata('A post-punk single.')).toContain('PUNK');
    expect(extractMetadata('R&B from Detroit.')).toContain('R&B');
    expect(extractMetadata('A lounge act covering Louis Armstrong.')).toContain('COVER');
    expect(extractMetadata('A 1977 private pressing.')).toContain('PRIVATE PRESS');
    expect(extractMetadata('Surf instrumentalists from Tacoma.')).toContain('INSTRUMENTAL');
  });

  test('a house band or house pianist is not the genre', () => {
    expect(extractMetadata("Birdland's house pianist on a Christmas record.")).not.toContain(
      'HOUSE'
    );
    expect(extractMetadata('A Chicago house 12-inch.')).toContain('HOUSE');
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
