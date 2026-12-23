import { describe, expect, test } from '@jest/globals';
import {
  badgesForRelease,
  badgesForTracks,
  creditActs,
  isVerifiedResult,
  pickRelease,
  primaryArtist,
  resultArtist,
  searchTitle,
  trackKey,
  tracksFromFrontmatter,
  tracksFromM3u8,
} from '../../scripts/genres/lib/discogs.mjs';

describe('tracksFromM3u8', () => {
  test('reads song and artist from CRLF playlists', () => {
    const text = '#EXTM3U\r\n#EXTINF:146,Virgin Mary Had One Son - Joan Baez\r\n/x.mp3\r\n';
    expect(tracksFromM3u8(text)).toEqual([
      { name: 'Virgin Mary Had One Son', artist: 'Joan Baez' },
    ]);
  });

  test('skips a line with no artist', () => {
    expect(tracksFromM3u8('#EXTINF:10,Untitled\n')).toEqual([]);
  });
});

describe('tracksFromFrontmatter', () => {
  test('pairs each name with the artist line under it', () => {
    const src = [
      'tracklist:',
      '  - name: "Zat You Santa Claus"',
      '    artist: "Buster Poindexter And His Banshees Of Blue"',
      '  - name: "Santa\'s Gone Surfin\'"',
      '    artist: "The Malibooz"',
    ].join('\n');
    expect(tracksFromFrontmatter(src)).toEqual([
      { name: 'Zat You Santa Claus', artist: 'Buster Poindexter And His Banshees Of Blue' },
      { name: "Santa's Gone Surfin'", artist: 'The Malibooz' },
    ]);
  });
});

describe('creditActs', () => {
  test('lists each act, and each without a trailing orchestra', () => {
    expect(creditActs('Little Esther & Mel Walker with Johnny Otis Orchestra')).toEqual([
      'Little Esther',
      'Mel Walker',
      'Johnny Otis Orchestra',
      'Johnny Otis',
    ]);
  });

  test('strips "and his orchestra"', () => {
    expect(creditActs('Lionel Hampton and His Orchestra')).toEqual([
      'Lionel Hampton and His Orchestra',
      'Lionel Hampton',
    ]);
  });
});

describe('searchTitle', () => {
  test('drops bracketed parts of a title', () => {
    expect(searchTitle("I'll Make Every Day Christmas (For My Woman)")).toBe(
      "I'll Make Every Day Christmas"
    );
    expect(searchTitle('Song [Remastered]')).toBe('Song');
  });
});

describe('primaryArtist', () => {
  test('takes the lead act of a compound credit', () => {
    expect(primaryArtist('Little Esther & Mel Walker with Johnny Otis Orchestra')).toBe(
      'Little Esther'
    );
    expect(primaryArtist('Run-DMC feat. Someone')).toBe('Run-DMC');
  });

  test('leaves a single act alone', () => {
    expect(primaryArtist('Joe Tex')).toBe('Joe Tex');
  });
});

const result = (title, extra = {}) => ({ id: 1, title, genre: [], style: [], ...extra });

describe('isVerifiedResult', () => {
  test('rejects a namesake that shares only a surname', () => {
    expect(isVerifiedResult('Davy Jones', result('Sharon Jones & The Dap-Kings - X'))).toBe(false);
  });

  test("accepts a credit where the lead act appears inside Discogs's billing", () => {
    const r = result('Johnny Otis Orchestra* With Little Esther And Mel Walker - Far Away Blues');
    expect(isVerifiedResult('Little Esther & Mel Walker with Johnny Otis Orchestra', r)).toBe(true);
  });

  test('a one-word lead act needs a second word of the credit to match', () => {
    const asked = 'Dean & Britta, Sonic Boom, Dean Wareham, Britta Phillips';
    expect(isVerifiedResult(asked, result('Dean Miller & Roger Miller - Old Toy Trains'))).toBe(
      false
    );
    expect(isVerifiedResult(asked, result('Dean & Britta - Back Numbers'))).toBe(true);
    expect(isVerifiedResult('Honey & The Bees', result('Honey And The Bees - Jing Jing'))).toBe(
      true
    );
  });

  test('a one-word artist with nothing else in the credit still matches', () => {
    expect(isVerifiedResult('Carpenters', result('Carpenters - Christmas Portrait'))).toBe(true);
  });

  test('ignores the "(2)" disambiguation suffix', () => {
    expect(resultArtist('Marcel (2) - Christmas')).toBe('Marcel');
    expect(isVerifiedResult('Marcel', result('Marcel (2) - Christmas'))).toBe(true);
  });

  test('never accepts a various-artists compilation', () => {
    expect(isVerifiedResult('Joe Tex', result('Various - Soul Christmas'))).toBe(false);
  });
});

describe('pickRelease', () => {
  test('skips a various-artists sampler for the release itself', () => {
    const picked = pickRelease('Joe Tex', [
      result('Various - Soul Christmas', { id: 1, style: ['Soul'] }),
      result('Joe Tex - Christmas Single', { id: 2, style: ['Rhythm & Blues'] }),
    ]);
    expect(picked).toMatchObject({ id: 2, compilation: false, styles: ['Rhythm & Blues'] });
  });

  test('a sampler alone is no match', () => {
    expect(pickRelease('Joe Tex', [result('Various - Soul Christmas')])).toBeNull();
  });

  test("falls back to the artist's own best-of and says so", () => {
    const picked = pickRelease('Joe Tex', [
      result('Joe Tex - Greatest Hits', { format: ['CD', 'Compilation'], style: ['Soul'] }),
    ]);
    expect(picked).toMatchObject({ compilation: true, styles: ['Soul'] });
  });

  test('a format tagged Compilation counts as one', () => {
    const picked = pickRelease('Joe Tex', [
      result('Joe Tex - Greatest Hits', { id: 1, format: ['Vinyl', 'LP', 'Compilation'] }),
      result('Joe Tex - Single', { id: 2 }),
    ]);
    expect(picked.id).toBe(2);
  });

  test('returns null when nothing verifies', () => {
    expect(pickRelease('Davy Jones', [result('Sharon Jones - X')])).toBeNull();
  });
});

describe('badgesForRelease', () => {
  test('reads styles first', () => {
    expect(badgesForRelease({ styles: ['Doo Wop'], genres: ['Funk / Soul'] })).toEqual(['DOO-WOP']);
  });

  test('falls back to genres when no style maps', () => {
    expect(badgesForRelease({ styles: ['Vocal'], genres: ['Jazz'] })).toEqual(['JAZZ']);
  });

  test('a broad genre maps to one badge', () => {
    expect(badgesForRelease({ styles: ['Holiday'], genres: ['Folk, World, & Country'] })).toEqual([
      'FOLK',
    ]);
    expect(badgesForRelease({ styles: [], genres: ['Funk / Soul'] })).toEqual(['SOUL']);
  });

  test('a release filed under many genres gets no fallback badges', () => {
    const genres = ['Jazz', 'Reggae', 'Funk / Soul', 'Blues', 'Folk, World, & Country'];
    expect(badgesForRelease({ styles: ['Holiday'], genres })).toEqual([]);
  });

  test('a missing release has no badges', () => {
    expect(badgesForRelease(null)).toEqual([]);
  });
});

describe('badgesForTracks', () => {
  const t = (name, artist) => ({ name, artist });
  const mbArtist = (matched, tags) => ({ looked: true, matched, tags });
  const dg = (styles) => ({ looked: true, release: { styles, genres: [] } });

  test('MusicBrainz wins where it has verified badges', () => {
    const tracks = [t('A', 'Ann'), t('B', 'Bob')];
    const mb = { artists: { Ann: mbArtist('Ann', ['jazz']), Bob: mbArtist('Bob', ['jazz']) } };
    const discogs = { tracks: { 'A - Ann': dg(['Doo Wop']), 'B - Bob': dg(['Doo Wop']) } };
    const out = badgesForTracks(tracks, mb, discogs);
    expect(out.badges).toEqual(['JAZZ']);
    expect(out.sources).toEqual({ musicbrainz: 2, discogs: 0 });
  });

  test('Discogs fills tracks MusicBrainz cannot verify', () => {
    const tracks = [t('A', 'Ann & Co'), t('B', 'Bob')];
    const mb = { artists: { 'Ann & Co': mbArtist('Someone Else', ['jazz']) } };
    const discogs = { tracks: { 'A - Ann & Co': dg(['Doo Wop']), 'B - Bob': dg(['Doo Wop']) } };
    const out = badgesForTracks(tracks, mb, discogs);
    expect(out.badges).toEqual(['DOO-WOP']);
    expect(out.sources).toEqual({ musicbrainz: 0, discogs: 2 });
  });

  test('one track is not enough for a badge', () => {
    const tracks = [t('A', 'Ann')];
    const out = badgesForTracks(
      tracks,
      { artists: {} },
      { tracks: { 'A - Ann': dg(['Doo Wop']) } }
    );
    expect(out.badges).toEqual([]);
  });

  test('keys tracks the way the cache does', () => {
    expect(trackKey(t('Song', 'Artist'))).toBe('Song - Artist');
  });
});
