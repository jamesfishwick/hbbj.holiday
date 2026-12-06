import { describe, expect, test } from '@jest/globals';
import {
  cleanTitle,
  confidenceFor,
  scoreCandidate,
  tokenOverlap,
} from '../../scripts/spotify/lib/match.mjs';

// Shape a Spotify search result the way the API returns one.
const candidate = (name, artists, durationMs = 180000) => ({
  name,
  artists: artists.map((a) => ({ name: a })),
  duration_ms: durationMs,
});

describe('cleanTitle', () => {
  // Every string here is taken from a real tracklist in content/mixes.
  test.each([
    ['Bruce Haak - I like christmas [GmQhpDvwWew]', 'Bruce Haak - I like christmas'],
    ['We Three Kings (2016 Remaster) [jk7KP4MX5aI]', 'We Three Kings'],
    [
      'Too Many Zooz - Funky Christmas feat. Big Freedia (Official Lyric Video)',
      'Too Many Zooz - Funky Christmas feat. Big Freedia',
    ],
    ['This Christmas - 2004 Digital Remaster', 'This Christmas'],
  ])('strips provenance from %s', (input, expected) => {
    expect(cleanTitle(input)).toBe(expected);
  });

  test('leaves a title that carries no provenance alone', () => {
    expect(cleanTitle('Zat You Santa Claus')).toBe('Zat You Santa Claus');
  });
});

describe('tokenOverlap', () => {
  test('ignores case, accents and punctuation', () => {
    expect(tokenOverlap("Santa's Gone Surfin'", 'santas gone surfin')).toBe(1);
  });

  test('is zero for unrelated strings', () => {
    expect(tokenOverlap('Jingle Bells', 'Blue Christmas')).toBe(0);
  });
});

describe('scoreCandidate', () => {
  const track = { name: 'Welcome Christmas', artist: 'Califone', duration: 130 };

  test('scores an exact title and artist at the top', () => {
    const score = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 130000), track);

    expect(confidenceFor(score)).toBe('exact');
  });

  // The failure this whole confidence scheme exists for: a different artist's
  // song of the same name scored 0.5 against Califone's and would have been
  // published as a match.
  test('does not call a same-title different-artist result a match', () => {
    const score = scoreCandidate(
      candidate('Welcome Christmas', ['Walk off the Earth'], 210000),
      track
    );

    expect(confidenceFor(score)).toBe('weak');
  });

  test('a duration within tolerance outranks one far away', () => {
    const close = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 132000), track);
    const far = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 320000), track);

    expect(close).toBeGreaterThan(far);
  });

  test('matches a track whose name and artist are the wrong way round', () => {
    // 2023's m3u8 was Artist - Title, and a few strays elsewhere still are.
    const reversed = { name: 'Jarvis Fishwick', artist: 'Jingle Bells on Trombone', duration: 25 };
    const score = scoreCandidate(
      candidate('Jingle Bells on Trombone', ['Jarvis Fishwick'], 25000),
      reversed
    );

    expect(confidenceFor(score)).toBe('exact');
  });

  test('ignores duration when the tracklist has none', () => {
    // Frontmatter years carry no timings, so scoring must not punish them.
    const noDuration = { name: 'Zat You Santa Claus', artist: 'Buster Poindexter', duration: null };
    const score = scoreCandidate(
      candidate('Zat You Santa Claus', ['Buster Poindexter'], 161000),
      noDuration
    );

    expect(confidenceFor(score)).toBe('exact');
  });
});

describe('confidenceFor', () => {
  test.each([
    [1.0, 'exact'],
    [0.85, 'exact'],
    [0.7, 'likely'],
    [0.5, 'weak'],
    [0.2, 'missing'],
  ])('scores %s as %s', (score, expected) => {
    expect(confidenceFor(score)).toBe(expected);
  });
});
