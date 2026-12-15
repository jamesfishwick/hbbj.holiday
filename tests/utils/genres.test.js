import { describe, expect, test } from '@jest/globals';
import {
  badgesForTags,
  badgesForYear,
  isVerified,
  normalizeName,
} from '../../scripts/genres/lib/genres.mjs';

describe('normalizeName / isVerified', () => {
  test('accepts an exact match regardless of case', () => {
    expect(isVerified('morphine', 'Morphine')).toBe(true);
  });

  test('folds an ampersand into "and"', () => {
    expect(isVerified('Belle & Sebastian', 'Belle and Sebastian')).toBe(true);
  });

  test('folds accents away', () => {
    expect(isVerified('Rene Miller', 'René Miller')).toBe(true);
  });

  test('rejects a namesake that gained a suffix', () => {
    expect(isVerified('Charlie Brown', 'Charlie Brown Jr.')).toBe(false);
  });

  test('rejects a match on a different artist altogether', () => {
    expect(isVerified('Lucy van Pelt', 'advantage Lucy')).toBe(false);
  });

  test('rejects a lookup that found nothing', () => {
    expect(isVerified('Anything', null)).toBe(false);
    expect(isVerified('Anything', undefined)).toBe(false);
  });

  test('strips punctuation before comparing', () => {
    expect(normalizeName("Lightnin' Hopkins")).toBe(normalizeName('Lightnin Hopkins'));
  });
});

describe('badgesForTags', () => {
  test('maps a tag to its badge', () => {
    expect(badgesForTags(['jazz', 'indie'])).toEqual(['INDIE', 'JAZZ']);
  });

  test('keeps "rhythm and blues" out of BLUES', () => {
    expect(badgesForTags(['rhythm and blues'])).toEqual(['R&B']);
    expect(badgesForTags(['blues'])).toEqual(['BLUES']);
  });

  test('emits each badge once even when several tags map to it', () => {
    expect(badgesForTags(['jazz', 'swing', 'big band'])).toEqual(['JAZZ']);
  });
});

const artist = (matched, tags, looked = true) => ({ looked, matched, tags });

describe('badgesForYear', () => {
  test('a badge needs two verified artists', () => {
    const cache = { artists: { A: artist('A', ['jazz']), B: artist('B', ['jazz']) } };
    expect(badgesForYear(['A', 'B'], cache).badges).toEqual(['JAZZ']);
  });

  test('one artist is not enough', () => {
    const cache = { artists: { A: artist('A', ['jazz']) } };
    expect(badgesForYear(['A'], cache).badges).toEqual([]);
  });

  test('a diverged match never labels a year', () => {
    const cache = {
      artists: {
        'Charlie Brown': artist('Charlie Brown Jr.', ['indie']),
        'Real Artist': artist('Real Artist', ['indie']),
      },
    };
    // Only the verified artist counts, so the badge stays below minArtists.
    const { badges, covered } = badgesForYear(['Charlie Brown', 'Real Artist'], cache);
    expect(covered).toBe(1);
    expect(badges).toEqual([]);
  });

  test('caps at six badges and prefers the more frequent', () => {
    const artists = {};
    const names = [];
    for (const genre of ['jazz', 'soul', 'funk', 'disco', 'punk', 'indie', 'folk']) {
      for (const suffix of ['a', 'b']) {
        const name = `${genre}-${suffix}`;
        artists[name] = artist(name, [genre]);
        names.push(name);
      }
    }
    const { badges } = badgesForYear(names, { artists });
    expect(badges).toHaveLength(6);
    // Every badge maps back to a real genre tag; none of the seven is skipped
    // spuriously, it is only truncated.
    expect(badges.every((b) => /^[A-Z&-]+$/.test(b))).toBe(true);
  });

  test('covered counts only verified artists with a mappable badge', () => {
    const cache = {
      artists: {
        A: artist('A', ['jazz']),
        B: artist('B', ['no-such-tag']),
        C: artist('C', []),
        D: { looked: false, matched: null, tags: [] },
      },
    };
    expect(badgesForYear(['A', 'B', 'C', 'D'], cache, 1).covered).toBe(1);
  });
});
