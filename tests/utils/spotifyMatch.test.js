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

  // The failure this whole scheme exists for. A different artist's song of the
  // same name once scored 0.5 here, enough to read as coverage. Both halves now
  // have to agree, so it does not reach the review pile at all.
  test('rejects a same-title different-artist result outright', () => {
    const score = scoreCandidate(
      candidate('Welcome Christmas', ['Walk off the Earth'], 210000),
      track
    );

    expect(confidenceFor(score)).toBe('missing');
  });

  // The mirror case, and the commoner one: a perfect artist match used to carry
  // a completely different song.
  test('rejects a same-artist different-song result outright', () => {
    const kozelek = { name: 'White Christmas', artist: 'Mark Kozelek', duration: 200 };
    const score = scoreCandidate(candidate('O Christmas Tree', ['Mark Kozelek'], 200000), kozelek);

    expect(confidenceFor(score)).toBe('missing');
  });

  // One m3u8 entry has a truncated title and no artist, so the title has to
  // carry the match on its own rather than failing the both-halves rule.
  test('matches on title alone when the tracklist has no artist', () => {
    const noArtist = { name: 'Rain, Sleet,', artist: '', duration: 172 };
    const score = scoreCandidate(
      candidate('Rain, Sleet, Snow', ['Paul Revere & The Raiders'], 172000),
      noArtist
    );

    expect(confidenceFor(score)).not.toBe('missing');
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

// Every threshold in match.mjs was unpinned: a mutation run moved
// MIN_HALF_OVERLAP to 0.9, DURATION_TOLERANCE_S to 60 and deleted the long-delta
// penalty with the whole suite still green, because every fixture above sits at a
// 0-or-1 extreme. These exercise the partial overlaps the constants exist to
// divide, so moving any one of them fails a case named for it.
describe('scoring thresholds', () => {
  // Two of three tokens is 0.667, one of three is 0.333, one of two is 0.5.
  const threeToken = { name: 'Dance of Sugar Plum', artist: 'Hal Mooney Orchestra', duration: 150 };

  test('admits a half that clears the overlap floor', () => {
    // artist 1 of 3 shared by containment against a 2-token candidate = 0.5.
    const score = scoreCandidate(
      candidate('Dance of Sugar Plum', ['Hal Mooney'], 150000),
      threeToken
    );
    expect(score).toBeGreaterThan(0);
  });

  test('refuses a half below the overlap floor', () => {
    // title shares 1 of 3 tokens (0.333), which sits under the floor, and the
    // artist shares nothing, so neither reading survives.
    const score = scoreCandidate(candidate('Dance Macabre', ['Pentatonix'], 150000), threeToken);
    expect(score).toBe(0);
  });

  test('a title-only match never reaches likely', () => {
    // A perfect title with no artist to corroborate it, plus the duration bonus,
    // would otherwise publish unreviewed.
    const noArtist = { name: 'Rain, Sleet, Snow', artist: '', duration: 172 };
    const score = scoreCandidate(
      candidate('Rain, Sleet, Snow', ['Paul Revere & The Raiders'], 172000),
      noArtist
    );
    expect(confidenceFor(score)).toBe('weak');
  });

  test('a title-only match below the floor is missing, not reviewable', () => {
    const noArtist = { name: 'Dance of Sugar Plum', artist: '', duration: 150 };
    const score = scoreCandidate(candidate('Dance Macabre', ['Pentatonix'], 150000), noArtist);
    expect(confidenceFor(score)).toBe('missing');
  });

  test('the duration bonus applies at the tolerance boundary and not past it', () => {
    const t = { name: 'Welcome Christmas', artist: 'Califone', duration: 100 };
    const atEdge = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 105000), t);
    const justPast = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 106000), t);
    expect(atEdge).toBeGreaterThan(justPast);
    expect(atEdge - justPast).toBeCloseTo(0.25, 5);
  });

  test('a delta over half a minute costs more than losing the bonus', () => {
    const t = { name: 'Welcome Christmas', artist: 'Califone', duration: 100 };
    const near = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 120000), t);
    const far = scoreCandidate(candidate('Welcome Christmas', ['Califone'], 131000), t);
    // 20s out loses the bonus only; 31s out also takes the penalty.
    expect(near - far).toBeCloseTo(0.15, 5);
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

  // The boundaries are inclusive. Flipping any >= to > survived the previous
  // suite, because no case sat on a boundary from below.
  test.each([
    [0.8499, 'likely'],
    [0.6, 'likely'],
    [0.5999, 'weak'],
    [0.35, 'weak'],
    [0.3499, 'missing'],
  ])('places %s just across a boundary as %s', (score, expected) => {
    expect(confidenceFor(score)).toBe(expected);
  });
});
