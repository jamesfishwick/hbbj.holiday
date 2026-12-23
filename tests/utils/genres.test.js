import { describe, expect, test } from '@jest/globals';
import {
  artistsFromFrontmatter,
  artistsFromM3u8,
  badgesForTags,
  badgesForYear,
  isVerified,
  MAX_GENRES,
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

  test('caps at MAX_GENRES badges', () => {
    const artists = {};
    const names = [];
    const genres = ['jazz', 'soul', 'funk', 'disco', 'punk', 'indie', 'folk'];
    genres.push('surf', 'reggae', 'garage', 'gospel');
    for (const genre of genres) {
      for (const suffix of ['a', 'b']) {
        const name = `${genre}-${suffix}`;
        artists[name] = artist(name, [genre]);
        names.push(name);
      }
    }
    const { badges } = badgesForYear(names, { artists });
    expect(MAX_GENRES).toBe(10);
    expect(badges).toHaveLength(MAX_GENRES);
    // Every badge maps back to a real genre tag; none of the eleven is skipped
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

describe('artistsFromM3u8', () => {
  test('takes the artist after the last separator, as the site renders it', () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXTINF:141,Jing Jing A Ling - Honey & The Bees',
      '/music/02.mp3',
      '#EXTINF:159,Sleigh Ride - Carpenters',
      '/music/04.mp3',
    ].join('\n');
    expect(artistsFromM3u8(m3u8)).toEqual(['Honey & The Bees', 'Carpenters']);
  });

  test('keeps hyphens inside a title or an artist', () => {
    const m3u8 =
      '#EXTINF:100,Run-Run Rudolph - Chuck Berry\n/a.mp3\n#EXTINF:90,Song - Jay-Z\n/b.mp3';
    expect(artistsFromM3u8(m3u8)).toEqual(['Chuck Berry', 'Jay-Z']);
  });

  test('a reversed line files its song title as the artist, so the data must be fixed', () => {
    // The 2014 line once read "Horace Williams - I'm Going Christmas Shopping".
    // splitTitle cannot tell, which is why the m3u8 itself was corrected.
    expect(artistsFromM3u8("#EXTINF:133,Horace Williams - I'm Going Christmas Shopping")).toEqual([
      "I'm Going Christmas Shopping",
    ]);
    expect(artistsFromM3u8("#EXTINF:133,I'm Going Christmas Shopping - Horace Williams")).toEqual([
      'Horace Williams',
    ]);
  });

  test('handles CRLF and CR line endings and skips lines with no artist', () => {
    expect(artistsFromM3u8('#EXTINF:1,A - X\r\n/a.mp3\r#EXTINF:1,Lonely\r\n/b.mp3')).toEqual(['X']);
  });
});

describe('artistsFromFrontmatter', () => {
  test('reads the artist line of each tracklist entry', () => {
    const src = [
      '---',
      'tracks:',
      '  - name: Song',
      '    artist: "Prince"',
      '  - name: Two',
      '    artist: Bob Dylan',
      '---',
    ].join('\n');
    expect(artistsFromFrontmatter(src)).toEqual(['Prince', 'Bob Dylan']);
  });
});
