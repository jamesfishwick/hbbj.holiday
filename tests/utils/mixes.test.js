import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { mockM3U8Content, mockMarkdownContent } from '../fixtures/mock-data';

// Create mock functions that will be shared
const mockReaddirSync = jest.fn();
const mockReadFileSync = jest.fn();
const mockExistsSync = jest.fn();
const mockStatSync = jest.fn(() => ({ isDirectory: () => true }));
const mockMatter = jest.fn();
const mockParserPush = jest.fn();
const mockParserEnd = jest.fn();
let mockParserManifest = { segments: [] };

// Mock modules
jest.mock('fs');
jest.mock('gray-matter');
jest.mock('m3u8-parser');

// Import mocked modules
const fs = require('node:fs');
const matter = require('gray-matter');
const { Parser } = require('m3u8-parser');

// Setup mocks
fs.readdirSync = mockReaddirSync;
fs.readFileSync = mockReadFileSync;
fs.existsSync = mockExistsSync;
fs.statSync = mockStatSync;
matter.mockImplementation(mockMatter);
Parser.mockImplementation(() => ({
  push: mockParserPush,
  end: mockParserEnd,
  get manifest() {
    return mockParserManifest;
  },
}));

// Import tested functions after mocks are configured
const {
  getMixesFoldersExport: getMixesFolders,
  getSortedMixes,
  getPostsSlugs,
  getPostBySlug,
  clearCache,
} = require('../../utils/mixes');

describe('getMixesFolders', () => {
  beforeEach(() => {
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
  });

  test('happy path returns array of mix folder objects', () => {
    mockReaddirSync.mockReturnValue(['2024', '2023', '2022']);

    const result = getMixesFolders();

    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({
      directory: '2024',
      filename: '2024.md',
      playlist: '2024.m3u8',
    });
    expect(mockReaddirSync).toHaveBeenCalledWith(expect.stringContaining('content/mixes'));
  });

  test('returns empty array when no folders found', () => {
    mockReaddirSync.mockReturnValue([]);

    const result = getMixesFolders();

    expect(result).toEqual([]);
  });
});

describe('getSortedMixes', () => {
  beforeEach(() => {
    clearCache(); // Clear the cached mixes between tests
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
    mockMatter.mockClear();
    mockParserPush.mockClear();
    mockParserEnd.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // Mock process.cwd() to return a consistent path
    jest.spyOn(process, 'cwd').mockReturnValue('/test');
  });

  afterEach(() => {
    console.error.mockRestore();
    process.cwd.mockRestore();
  });

  test('happy path parses M3U8 and returns formatted mixes', async () => {
    mockReaddirSync.mockReturnValue(['2024']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      if (path.includes('.m3u8')) {
        return mockM3U8Content;
      }
      return '';
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2024,
        description: 'Holiday music mix for 2024',
        date: new Date('2024-12-25'),
      },
      excerpt: 'A collection of classic holiday songs',
      content: '# HBBJ 2024\n\nWelcome to the 2024 holiday mix!',
    });

    // An EXTINF title reads "Song - Artist", the orientation every m3u8 under
    // content/mixes uses.
    mockParserManifest = {
      segments: [
        { title: 'Silent Night - Bing Crosby', uri: 'track1.mp3', duration: 180 },
        { title: 'White Christmas - Frank Sinatra', uri: 'track2.mp3', duration: 200 },
      ],
    };

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    expect(result[0]).toHaveProperty('slug', '2024');
    expect(result[0]).toHaveProperty('frontmatter');
    expect(result[0]).toHaveProperty('playlist');
    expect(result[0].playlist).toHaveLength(2);
    expect(result[0].playlist[0].name).toBe('Silent Night');
    expect(result[0].playlist[0].singer).toBe('Bing Crosby');
  });

  test('falls back to Spotify tracks when M3U8 file not found', async () => {
    mockReaddirSync.mockReturnValue(['2022']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      throw new Error('M3U8 file not found');
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2022,
        description: 'Holiday music mix for 2022',
        date: new Date('2022-12-25'),
        tracklist: [
          { name: 'Last Christmas', artist: 'Wham!' },
          { name: 'All I Want for Christmas', singer: 'Mariah Carey' },
        ],
      },
      excerpt: 'Spotify-powered mix',
      content: '# HBBJ 2022',
    });

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toHaveLength(2);
    expect(result[0].playlist[0]).toEqual({
      name: 'Last Christmas',
      singer: 'Wham!',
      musicSrc: '',
      cover: '/2022/2022.jpg',
      duration: null,
    });
    expect(result[0].playlist[1].singer).toBe('Mariah Carey');
  });

  test('returns empty playlist when M3U8 missing and no Spotify tracks', async () => {
    mockReaddirSync.mockReturnValue(['2021']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      throw new Error('M3U8 file not found');
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2021,
        description: 'Holiday music mix for 2021',
        date: new Date('2021-12-25'),
      },
      excerpt: 'Mix without playlist',
      content: '# HBBJ 2021',
    });

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toEqual([]);
  });

  test('handles empty M3U8 playlist correctly', async () => {
    mockReaddirSync.mockReturnValue(['2020']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      if (path.includes('.m3u8')) {
        return '#EXTM3U';
      }
      return '';
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2020,
        description: 'Holiday music mix for 2020',
        date: new Date('2020-12-25'),
      },
      excerpt: 'Empty playlist mix',
      content: '# HBBJ 2020',
    });

    mockParserManifest = {
      segments: [],
    };

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toEqual([]);
  });

  test('sorts mixes by date in descending order', async () => {
    mockReaddirSync.mockReturnValue(['2024', '2022', '2023']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((_path) => Buffer.from(mockMarkdownContent));

    let callCount = 0;
    mockMatter.mockImplementation(() => {
      const dates = [new Date('2024-12-25'), new Date('2022-12-25'), new Date('2023-12-25')];
      const titles = [2024, 2022, 2023];
      return {
        data: {
          title: titles[callCount],
          date: dates[callCount++],
        },
        excerpt: '',
        content: '',
      };
    });

    const result = await getSortedMixes();

    expect(result).toHaveLength(3);
    expect(result[0].frontmatter.title).toBe(2024);
    expect(result[1].frontmatter.title).toBe(2023);
    expect(result[2].frontmatter.title).toBe(2022);
  });

  test('handles invalid playlist data gracefully', async () => {
    mockReaddirSync.mockReturnValue(['2019']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      if (path.includes('.m3u8')) {
        return null;
      }
      return '';
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2019,
        date: new Date('2019-12-25'),
      },
      excerpt: '',
      content: '',
    });

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toEqual([]);
  });

  test('handles playlist with malformed track titles', async () => {
    mockReaddirSync.mockReturnValue(['2018']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      if (path.includes('.m3u8')) {
        return '#EXTM3U\n#EXTINF:-1,\ntrack.mp3';
      }
      return '';
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2018,
        date: new Date('2018-12-25'),
      },
      excerpt: '',
      content: '',
    });

    mockParserManifest = {
      segments: [
        { title: null, uri: 'track.mp3' },
        { uri: 'track2.mp3' }, // No title property
      ],
    };

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toHaveLength(2);
    expect(result[0].playlist[0].name).toBe('Unknown');
    expect(result[0].playlist[0].singer).toBe('Unknown');
    expect(result[0].playlist[1].name).toBe('Unknown');
    expect(result[0].playlist[1].singer).toBe('Unknown');
  });

  test('handles playlist with empty string in title parts', async () => {
    mockReaddirSync.mockReturnValue(['2017']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (path.includes('.md')) {
        return Buffer.from(mockMarkdownContent);
      }
      if (path.includes('.m3u8')) {
        return '#EXTM3U';
      }
      return '';
    });

    mockMatter.mockReturnValue({
      data: {
        title: 2017,
        date: new Date('2017-12-25'),
      },
      excerpt: '',
      content: '',
    });

    mockParserManifest = {
      segments: [
        { title: ' - Artist Name', uri: 'track1.mp3' }, // Empty song part
        { title: 'Song Name - ', uri: 'track2.mp3' }, // Empty artist part
        { title: 'Valid Song - Valid Artist', uri: 'track3.mp3' },
      ],
    };

    const result = await getSortedMixes();

    expect(result).toBeDefined();
    expect(result[0].playlist).toHaveLength(3);
    expect(result[0].playlist[0].name).toBe(''); // Empty string after trim stays empty (truthy check passes)
    expect(result[0].playlist[0].singer).toBe('Artist Name');
    expect(result[0].playlist[1].name).toBe('Song Name');
    expect(result[0].playlist[1].singer).toBe(''); // Empty string after trim stays empty (truthy check passes)
    expect(result[0].playlist[2].name).toBe('Valid Song');
    expect(result[0].playlist[2].singer).toBe('Valid Artist');
  });

  test('keeps a hyphen that belongs to the song title or the artist name', async () => {
    mockReaddirSync.mockReturnValue(['2019']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) =>
      path.includes('.md') ? Buffer.from(mockMarkdownContent) : '#EXTM3U'
    );
    mockMatter.mockReturnValue({
      data: { title: 2019, date: new Date('2019-12-25') },
      excerpt: '',
      content: '',
    });

    // Every one of these is a real title from content/mixes. Splitting on each
    // hyphen truncated the artist or dropped it outright.
    mockParserManifest = {
      segments: [
        { title: 'Gift X-change - Calexico', uri: 'a.mp3', duration: 193 },
        { title: 'The Night Before Christmas - Eek-A-Mouse', uri: 'b.mp3', duration: 326 },
        {
          title: 'Silent Night (Re-Recorded Version) - The Temptations',
          uri: 'c.mp3',
          duration: 363,
        },
        {
          title: '14-Punch-Bowl-Full-of-Joy - Sonny Columbus & the Del Fuegos',
          uri: 'd.mp3',
          duration: 214,
        },
      ],
    };

    const { playlist } = (await getSortedMixes())[0];

    expect(playlist.map((t) => [t.name, t.singer])).toEqual([
      ['Gift X-change', 'Calexico'],
      ['The Night Before Christmas', 'Eek-A-Mouse'],
      ['Silent Night (Re-Recorded Version)', 'The Temptations'],
      ['14-Punch-Bowl-Full-of-Joy', 'Sonny Columbus & the Del Fuegos'],
    ]);
  });

  test('splits on the last separator, so a remix suffix stays with the song', async () => {
    mockReaddirSync.mockReturnValue(['2021']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) =>
      path.includes('.md') ? Buffer.from(mockMarkdownContent) : '#EXTM3U'
    );
    mockMatter.mockReturnValue({
      data: { title: 2021, date: new Date('2021-12-25') },
      excerpt: '',
      content: '',
    });

    mockParserManifest = {
      segments: [
        {
          title: 'Yuletide Throwdown - Cut Chemist Remix - Blondie/Fab 5 Freddy/Cut Chemist',
          uri: 'a.mp3',
          duration: 287,
        },
        { title: 'This Christmas - Alternate Version - Diana Ross', uri: 'b.mp3', duration: 250 },
      ],
    };

    const { playlist } = (await getSortedMixes())[0];

    expect(playlist[0].name).toBe('Yuletide Throwdown - Cut Chemist Remix');
    expect(playlist[0].singer).toBe('Blondie/Fab 5 Freddy/Cut Chemist');
    expect(playlist[1].name).toBe('This Christmas - Alternate Version');
    expect(playlist[1].singer).toBe('Diana Ross');
  });

  test('carries the EXTINF duration through, rounded, and nulls it when absent', async () => {
    mockReaddirSync.mockReturnValue(['2016']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) =>
      path.includes('.md') ? Buffer.from(mockMarkdownContent) : '#EXTM3U'
    );
    mockMatter.mockReturnValue({
      data: { title: 2016, date: new Date('2016-12-25') },
      excerpt: '',
      content: '',
    });

    mockParserManifest = {
      segments: [
        { title: 'Whole - Artist', uri: 'a.mp3', duration: 143 },
        { title: 'Fractional - Artist', uri: 'b.mp3', duration: 172.6 },
        { title: 'Missing - Artist', uri: 'c.mp3' },
      ],
    };

    const { playlist } = (await getSortedMixes())[0];

    expect(playlist[0].duration).toBe(143);
    expect(playlist[1].duration).toBe(173);
    // null rather than undefined, because this value reaches page props through
    // getStaticProps, which refuses undefined outright.
    expect(playlist[2].duration).toBeNull();
  });

  test('drops a dangling hyphen left after the artist', async () => {
    mockReaddirSync.mockReturnValue(['2020']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) =>
      path.includes('.md') ? Buffer.from(mockMarkdownContent) : '#EXTM3U'
    );
    mockMatter.mockReturnValue({
      data: { title: 2020, date: new Date('2020-12-25') },
      excerpt: '',
      content: '',
    });

    mockParserManifest = {
      segments: [
        {
          title: 'クリスマス・イブ (Christmas Eve) - Tatsuro Yamashita -',
          uri: 'a.mp3',
          duration: 255,
        },
      ],
    };

    const { playlist } = (await getSortedMixes())[0];

    expect(playlist[0].name).toBe('クリスマス・イブ (Christmas Eve)');
    expect(playlist[0].singer).toBe('Tatsuro Yamashita');
  });
});

describe('formatPlaylist title parsing', () => {
  beforeEach(() => {
    clearCache();
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
    mockMatter.mockClear();
    mockParserPush.mockClear();
    mockParserEnd.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(process, 'cwd').mockReturnValue('/test');
  });

  afterEach(() => {
    console.error.mockRestore();
    process.cwd.mockRestore();
  });

  // Drive getSortedMixes with a single year whose segments are supplied by the
  // caller, so a case only has to name its titles.
  async function parseTitles(segments) {
    mockReaddirSync.mockReturnValue(['2099']);
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((path) => {
      if (String(path).includes('.md')) return Buffer.from(mockMarkdownContent);
      if (String(path).includes('.m3u8')) return mockM3U8Content;
      return '';
    });
    mockMatter.mockReturnValue({
      data: { title: 2099, date: new Date('2099-12-25') },
      excerpt: '',
      content: '',
    });
    mockParserManifest = { segments };

    const result = await getSortedMixes();
    return result[0].playlist;
  }

  // Every title below is a verbatim #EXTINF line from content/mixes, and each one
  // was rendered wrong by the previous split on a bare hyphen. They are kept as
  // real data rather than invented strings because a synthetic "Song - Artist"
  // fixture passes under both the broken and the fixed implementation, so it
  // could never have caught this.
  const REAL_MANGLED_TITLES = [
    ['2007', 'Gift X-change - Calexico', 'Gift X-change', 'Calexico'],
    ['2008', 'Feliz Navi-Nada - El Vez', 'Feliz Navi-Nada', 'El Vez'],
    ['2012', "Christmas '83 - Centro-matic", "Christmas '83", 'Centro-matic'],
    [
      '2013',
      'Jingle Bells - Sy Mann with Jean-Jacques Perrey',
      'Jingle Bells',
      'Sy Mann with Jean-Jacques Perrey',
    ],
    [
      '2013',
      '14-Punch-Bowl-Full-of-Joy - Sonny Columbus & the Del Fuegos',
      '14-Punch-Bowl-Full-of-Joy',
      'Sonny Columbus & the Del Fuegos',
    ],
    [
      '2014',
      'The Night Before Christmas - Eek-A-Mouse',
      'The Night Before Christmas',
      'Eek-A-Mouse',
    ],
    [
      '2018',
      "Santa's Little Helper - Evan Johns and his H-Bombs",
      "Santa's Little Helper",
      'Evan Johns and his H-Bombs',
    ],
    [
      '2019',
      'Silent Night (Re-Recorded Version) - The Temptations',
      'Silent Night (Re-Recorded Version)',
      'The Temptations',
    ],
  ];

  test.each(
    REAL_MANGLED_TITLES
  )('keeps hyphens inside a title (%s)', async (_year, title, expectedName, expectedSinger) => {
    const playlist = await parseTitles([{ title, uri: 'track.mp3' }]);

    expect(playlist[0].name).toBe(expectedName);
    expect(playlist[0].singer).toBe(expectedSinger);
  });

  // Two 2021 titles carry the separator inside the song name itself, so the split
  // has to happen at the rightmost one rather than the first.
  const MULTI_SEPARATOR_TITLES = [
    [
      'Yuletide Throwdown - Cut Chemist Remix - Blondie/Fab 5 Freddy/Cut Chemist',
      'Yuletide Throwdown - Cut Chemist Remix',
      'Blondie/Fab 5 Freddy/Cut Chemist',
    ],
    [
      'This Christmas - Alternate Version - Diana Ross',
      'This Christmas - Alternate Version',
      'Diana Ross',
    ],
  ];

  test.each(
    MULTI_SEPARATOR_TITLES
  )('splits at the rightmost separator (%s)', async (title, expectedName, expectedSinger) => {
    const playlist = await parseTitles([{ title, uri: 'track.mp3' }]);

    expect(playlist[0].name).toBe(expectedName);
    expect(playlist[0].singer).toBe(expectedSinger);
  });

  test('drops a dangling separator rather than reading it as the artist', async () => {
    // 2020, verbatim.
    const playlist = await parseTitles([
      { title: 'クリスマス・イブ (Christmas Eve) - Tatsuro Yamashita - ', uri: 'track.mp3' },
    ]);

    expect(playlist[0].name).toBe('クリスマス・イブ (Christmas Eve)');
    expect(playlist[0].singer).toBe('Tatsuro Yamashita');
  });

  test('reports an unparseable artist as Unknown', async () => {
    // 2018, verbatim: a truncated title carrying no artist at all.
    const playlist = await parseTitles([{ title: 'Rain, Sleet, ', uri: 'track.mp3' }]);

    expect(playlist[0].name).toBe('Rain, Sleet,');
    expect(playlist[0].singer).toBe('Unknown');
  });

  test('carries #EXTINF durations as whole seconds', async () => {
    const playlist = await parseTitles([
      { title: 'Rain, Sleet, ', uri: 'a.mp3', duration: 172 },
      { title: 'Zat You Santa Claus - Buster Poindexter', uri: 'b.mp3', duration: 160.52 },
      { title: 'No Duration - Someone', uri: 'c.mp3' },
    ]);

    expect(playlist[0].duration).toBe(172);
    // Rounded, because the tracklist renders seconds with a modulo.
    expect(playlist[1].duration).toBe(161);
    expect(playlist[2].duration).toBeNull();
  });
});

describe('getPostsSlugs', () => {
  beforeEach(() => {
    mockReaddirSync.mockClear();
  });

  test('happy path returns array of slug objects', () => {
    mockReaddirSync.mockReturnValue(['2024', '2023']);

    const result = getPostsSlugs();

    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      params: { slug: '2024' },
    });
    expect(result[1]).toEqual({
      params: { slug: '2023' },
    });
  });

  test('returns empty array when no folders found', () => {
    mockReaddirSync.mockReturnValue([]);

    const result = getPostsSlugs();

    expect(result).toEqual([]);
  });
});

describe('getPostBySlug Spotify coverage', () => {
  beforeEach(() => {
    clearCache();
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
    mockMatter.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(process, 'cwd').mockReturnValue('/test');
  });

  afterEach(() => {
    console.error.mockRestore();
    process.cwd.mockRestore();
  });

  // Drive one three-track year whose sidecar the caller supplies, so each
  // coverage case can be asked for without a fixture file on disk.
  async function postWithSidecar(sidecar) {
    mockReaddirSync.mockReturnValue(['2099']);
    mockExistsSync.mockImplementation((path) => {
      const p = String(path);
      if (p.includes('peaks.json')) return false;
      if (p.includes('spotify.json')) return sidecar !== null;
      return true;
    });
    mockReadFileSync.mockImplementation((path) => {
      const p = String(path);
      if (p.includes('spotify.json')) return JSON.stringify(sidecar);
      if (p.includes('.md')) return Buffer.from(mockMarkdownContent);
      if (p.includes('.m3u8')) return mockM3U8Content;
      return '';
    });
    mockMatter.mockReturnValue({
      data: { title: 2099, date: new Date('2099-12-25') },
      excerpt: '',
      content: '',
    });
    mockParserManifest = {
      segments: [
        { title: 'One - A', uri: 'a.mp3', duration: 10 },
        { title: 'Two - B', uri: 'b.mp3', duration: 20 },
        { title: 'Three - C', uri: 'c.mp3', duration: 30 },
      ],
    };
    return (await getPostBySlug('2099')).post;
  }

  test('reports null when no match has ever been run', async () => {
    const post = await postWithSidecar(null);

    // Null rather than zero: "none found" and "never looked" are different
    // answers and must not render the same.
    expect(post.spotifyCoverage).toBeNull();
    expect(post.playlist.every((t) => t.spotifyUri === null)).toBe(true);
  });

  test('counts only the tracks that matched', async () => {
    const post = await postWithSidecar({
      scorer: 2,
      total: 3,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: null },
        { index: 2, source: { name: 'Three', artist: 'C' }, uri: 'spotify:track:ccc' },
      ],
    });

    expect(post.spotifyCoverage).toEqual({ matched: 2, total: 3 });
  });

  test('merges each uri onto its own track by index', async () => {
    const post = await postWithSidecar({
      scorer: 2,
      total: 3,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: null },
        { index: 2, source: { name: 'Three', artist: 'C' }, uri: 'spotify:track:ccc' },
      ],
    });

    expect(post.playlist.map((t) => t.spotifyUri)).toEqual([
      'spotify:track:aaa',
      null,
      'spotify:track:ccc',
    ]);
  });

  test('reports zero matched when the sidecar found nothing', async () => {
    const post = await postWithSidecar({
      scorer: 2,
      total: 3,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: null },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: null },
        { index: 2, source: { name: 'Three', artist: 'C' }, uri: null },
      ],
    });

    // Distinct from the null case above, and that distinction is the point.
    expect(post.spotifyCoverage).toEqual({ matched: 0, total: 3 });
  });

  test('drops a uri whose row names a different track', async () => {
    // What a reorder of the m3u8 looks like: positions still line up, so a
    // positional read hands row 0's URI to a track it was never matched against.
    const post = await postWithSidecar({
      scorer: 2,
      total: 3,
      tracks: [
        { index: 0, source: { name: 'Three', artist: 'C' }, uri: 'spotify:track:ccc' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: 'spotify:track:bbb' },
        { index: 2, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
      ],
    });

    // Only the middle row still names the track sitting at its position.
    expect(post.playlist.map((t) => t.spotifyUri)).toEqual([null, 'spotify:track:bbb', null]);
    expect(post.spotifyCoverage).toEqual({ matched: 1, total: 3 });
  });

  test('tolerates case and spacing drift in a row name', async () => {
    const post = await postWithSidecar({
      scorer: 2,
      total: 3,
      tracks: [
        { index: 0, source: { name: '  one  ', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: null },
        { index: 2, source: { name: 'THREE', artist: 'C' }, uri: 'spotify:track:ccc' },
      ],
    });

    expect(post.spotifyCoverage).toEqual({ matched: 2, total: 3 });
  });

  test('ignores a sidecar holding a different number of rows', async () => {
    const post = await postWithSidecar({
      scorer: 2,
      total: 2,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: 'spotify:track:bbb' },
      ],
    });

    // No position is trustworthy against a tracklist of a different length, so
    // this reads as never measured instead of as partial coverage.
    expect(post.spotifyCoverage).toBeNull();
    expect(post.playlist.every((t) => t.spotifyUri === null)).toBe(true);
  });

  test('ignores a sidecar written by a different scoring rule', async () => {
    const post = await postWithSidecar({
      scorer: 1,
      total: 3,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: 'spotify:track:bbb' },
        { index: 2, source: { name: 'Three', artist: 'C' }, uri: 'spotify:track:ccc' },
      ],
    });

    // A scoring change alters which candidates count as a match, so rows from an
    // older rule would publish the wrong recording under a figure that looks
    // measured. Reads as never measured until the matcher runs again.
    expect(post.spotifyCoverage).toBeNull();
    expect(post.playlist.every((t) => t.spotifyUri === null)).toBe(true);
  });

  test('ignores a sidecar carrying no scorer at all', async () => {
    // Three rows that all agree by name and length, so the scorer field is the
    // only thing that can reject this. A shorter fixture passes on the length
    // check instead and never exercises the gate.
    const post = await postWithSidecar({
      total: 3,
      tracks: [
        { index: 0, source: { name: 'One', artist: 'A' }, uri: 'spotify:track:aaa' },
        { index: 1, source: { name: 'Two', artist: 'B' }, uri: 'spotify:track:bbb' },
        { index: 2, source: { name: 'Three', artist: 'C' }, uri: 'spotify:track:ccc' },
      ],
    });

    expect(post.spotifyCoverage).toBeNull();
  });

  test('reports null for a sidecar with no tracks array at all', async () => {
    const post = await postWithSidecar({});

    // A truthy but shapeless object used to render as a measured zero.
    expect(post.spotifyCoverage).toBeNull();
  });

  test('survives an unreadable sidecar rather than failing the build', async () => {
    mockReaddirSync.mockReturnValue(['2099']);
    mockExistsSync.mockImplementation((path) => !String(path).includes('peaks.json'));
    mockReadFileSync.mockImplementation((path) => {
      const p = String(path);
      if (p.includes('spotify.json')) return '{ not json';
      if (p.includes('.md')) return Buffer.from(mockMarkdownContent);
      if (p.includes('.m3u8')) return mockM3U8Content;
      return '';
    });
    mockMatter.mockReturnValue({
      data: { title: 2099, date: new Date('2099-12-25') },
      excerpt: '',
      content: '',
    });
    mockParserManifest = { segments: [{ title: 'One - A', uri: 'a.mp3', duration: 10 }] };

    const { post } = await getPostBySlug('2099');

    expect(post.spotifyCoverage).toBeNull();
    expect(post.playlist).toHaveLength(1);
  });
});

describe('getPostBySlug player capabilities', () => {
  beforeEach(() => {
    clearCache();
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
    mockMatter.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(process, 'cwd').mockReturnValue('/test');
  });

  afterEach(() => {
    console.error.mockRestore();
    process.cwd.mockRestore();
  });

  // Build one year whose audio and Spotify id are set independently, so each
  // quadrant of the capability matrix can be asked for directly.
  async function playersFor({ hasAudio, playlistId }) {
    mockReaddirSync.mockReturnValue(['2099']);
    // No peaks.json for this year; everything else the loader probes exists.
    mockExistsSync.mockImplementation((path) => !String(path).includes('peaks.json'));
    mockReadFileSync.mockImplementation((path) => {
      if (String(path).includes('.md')) return Buffer.from(mockMarkdownContent);
      if (String(path).includes('.m3u8')) return mockM3U8Content;
      return '';
    });

    const data = { title: 2099, date: new Date('2099-12-25') };
    if (playlistId) data.spotifyPlaylistId = playlistId;
    mockMatter.mockReturnValue({ data, excerpt: '', content: '' });

    mockParserManifest = hasAudio
      ? { segments: [{ title: 'A Song - An Artist', uri: 'a.mp3', duration: 100 }] }
      : { segments: [] };

    const result = await getPostBySlug('2099');
    return result.post.players;
  }

  test('a year with audio and no playlist offers the native player only', async () => {
    expect(await playersFor({ hasAudio: true, playlistId: null })).toEqual({
      native: true,
      spotify: false,
    });
  });

  test('a year with a playlist and no audio offers the embed only', async () => {
    expect(await playersFor({ hasAudio: false, playlistId: 'abc123' })).toEqual({
      native: false,
      spotify: true,
    });
  });

  test('a year with both offers both', async () => {
    expect(await playersFor({ hasAudio: true, playlistId: 'abc123' })).toEqual({
      native: true,
      spotify: true,
    });
  });

  test('a year with neither offers neither', async () => {
    expect(await playersFor({ hasAudio: false, playlistId: null })).toEqual({
      native: false,
      spotify: false,
    });
  });
});

describe('getPostBySlug', () => {
  beforeEach(() => {
    clearCache(); // Clear the cached mixes between tests
    mockReaddirSync.mockClear();
    mockReadFileSync.mockClear();
    mockExistsSync.mockClear();
    mockMatter.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(process, 'cwd').mockReturnValue('/test');
  });

  afterEach(() => {
    console.error.mockRestore();
    process.cwd.mockRestore();
  });

  test('happy path returns mix with previous and next posts', async () => {
    mockReaddirSync.mockReturnValue(['2024', '2023', '2022']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((_path) => Buffer.from(mockMarkdownContent));

    let callCount = 0;
    mockMatter.mockImplementation(() => {
      const dates = [new Date('2024-12-25'), new Date('2023-12-25'), new Date('2022-12-25')];
      const titles = [2024, 2023, 2022];
      return {
        data: {
          title: titles[callCount],
          date: dates[callCount++],
        },
        excerpt: 'Excerpt',
        content: 'Content',
      };
    });

    const result = await getPostBySlug('2023');

    expect(result).toBeDefined();
    expect(result.frontmatter.title).toBe(2023);
    // Seo builds the canonical URL and the Article/MusicPlaylist schema from this,
    // so dropping it silently canonicalises every mix page to the site root.
    expect(result.post.slug).toBe('2023');
    expect(result.previousPost).toBeDefined();
    expect(result.previousPost.slug).toBe('2022');
    expect(result.nextPost).toBeDefined();
    expect(result.nextPost.slug).toBe('2024');
  });

  test('first post has no next post', async () => {
    mockReaddirSync.mockReturnValue(['2024', '2023']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((_path) => Buffer.from(mockMarkdownContent));

    let callCount = 0;
    mockMatter.mockImplementation(() => {
      const dates = [new Date('2024-12-25'), new Date('2023-12-25')];
      const titles = [2024, 2023];
      return {
        data: {
          title: titles[callCount],
          date: dates[callCount++],
        },
        excerpt: 'Excerpt',
        content: 'Content',
      };
    });

    const result = await getPostBySlug('2024');

    expect(result.nextPost).toBeUndefined();
    expect(result.previousPost).toBeDefined();
    expect(result.previousPost.slug).toBe('2023');
  });

  test('last post has no previous post', async () => {
    mockReaddirSync.mockReturnValue(['2024', '2023']);
    mockExistsSync.mockReturnValue(false);
    mockReadFileSync.mockImplementation((_path) => Buffer.from(mockMarkdownContent));

    let callCount = 0;
    mockMatter.mockImplementation(() => {
      const dates = [new Date('2024-12-25'), new Date('2023-12-25')];
      const titles = [2024, 2023];
      return {
        data: {
          title: titles[callCount],
          date: dates[callCount++],
        },
        excerpt: 'Excerpt',
        content: 'Content',
      };
    });

    const result = await getPostBySlug('2023');

    expect(result.previousPost).toBeUndefined();
    expect(result.nextPost).toBeDefined();
    expect(result.nextPost.slug).toBe('2024');
  });
});
