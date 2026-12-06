import fs from 'node:fs';
import matter from 'gray-matter';
import { Parser } from 'm3u8-parser';

// In-memory cache for build-time performance
let cachedMixes = null;

function getMixesFolders() {
  // Get all mixes folders located in `content/mixes`
  const mixesPath = `${process.cwd()}/content/mixes`;
  const postsFolders = fs
    .readdirSync(mixesPath)
    .filter((folderName) => {
      // Filter out system files and non-directories
      if (folderName.startsWith('.')) return false;
      const fullPath = `${mixesPath}/${folderName}`;
      return fs.statSync(fullPath).isDirectory();
    })
    .map((folderName) => ({
      directory: folderName,
      filename: `${folderName}.md`,
      playlist: `${folderName}.m3u8`,
    }));

  return postsFolders;
}

// Get day in format: Month day, Year. e.g. April 19, 2020
function getFormattedDate(date) {
  const options = { year: 'numeric', month: 'long', day: 'numeric' };
  const formattedDate = date.toLocaleDateString('en-US', options);

  return formattedDate;
}

const TITLE_SEPARATOR = ' - ';

// Split an #EXTINF title into song and artist. Neither the first nor the literal
// last separator is correct: a song title may contain the separator itself, and a
// title may end in a dangling one. So prefer the rightmost separator that leaves a
// non-empty artist, then fall back to the rightmost separator at all so a title
// ending in one still yields its song name. Splitting on a bare hyphen, which this
// did previously, truncates every title or artist containing one.
function splitTitle(rawTitle) {
  const title = String(rawTitle ?? '');
  if (title.trim() === '') return ['Unknown', 'Unknown'];

  let index = -1;
  let rightmost = -1;
  for (
    let i = title.lastIndexOf(TITLE_SEPARATOR);
    i !== -1;
    i = title.lastIndexOf(TITLE_SEPARATOR, i - 1)
  ) {
    if (rightmost === -1) rightmost = i;
    if (title.slice(i + TITLE_SEPARATOR.length).trim() !== '') {
      index = i;
      break;
    }
    if (i === 0) break;
  }
  if (index === -1) index = rightmost;
  if (index === -1) return [title.trim(), 'Unknown'];

  return [
    title.slice(0, index).trim(),
    title
      .slice(index + TITLE_SEPARATOR.length)
      .replace(/\s*-\s*$/, '')
      .trim(),
  ];
}

// Waveform peaks are generated offline by scripts/generate-waveform-peaks.mjs and
// committed, so the build needs no decoder and the player can draw a waveform
// before fetching any audio. A year without the file simply has no waveform.
// Spotify match results are produced offline by scripts/spotify/match-tracks.mjs
// and committed, so the build calls no API and a changed match shows up as a
// reviewable diff. A year without the file simply has no coverage data.
function readSpotifyMatches(directory) {
  const matchPath = `content/mixes/${directory}/spotify.json`;
  if (!fs.existsSync(matchPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(matchPath, 'utf8'));
  } catch (err) {
    console.error(`${matchPath}: unreadable, continuing without coverage`, err.message);
    return null;
  }
}

function readPeaks(directory) {
  const peaksPath = `content/mixes/${directory}/peaks.json`;
  if (!fs.existsSync(peaksPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(peaksPath, 'utf8'));
    // Filenames are compared after Unicode normalisation because the filesystem
    // stores them decomposed while the m3u8 carries them composed, so a name
    // holding an accent or a kana mark will not match byte for byte.
    const byName = new Map();
    for (const [name, points] of Object.entries(raw)) {
      byName.set(name.normalize('NFC'), points);
    }
    return byName;
  } catch (err) {
    console.error(`${peaksPath}: unreadable, continuing without waveforms`, err.message);
    return null;
  }
}

// peaks.json is keyed by the real filename while musicSrc may be percent-encoded,
// and the filesystem stores names decomposed while the m3u8 carries them composed.
function decodeFilename(musicSrc) {
  const basename = String(musicSrc || '')
    .split('/')
    .pop();
  try {
    return decodeURIComponent(basename).normalize('NFC');
  } catch {
    return basename.normalize('NFC');
  }
}

function formatPlaylist(playlist, directory) {
  return playlist.segments.map((item) => {
    const [name, singer] = splitTitle(item.title);
    const basename = item.uri.split('/').pop();
    // Some m3u8 files percent-encode their paths while peaks.json is keyed by the
    // real filename, so a lookup has to try both spellings.
    let _decodedBasename = basename;
    try {
      _decodedBasename = decodeURIComponent(basename);
    } catch {
      // A malformed escape sequence leaves the raw name as the only candidate.
    }

    return {
      name,
      singer,
      musicSrc: `/${directory}/${basename}`,
      cover: `/${directory}/${directory}.jpg`,
      // Rounded because the tracklist renders seconds with a modulo and would
      // otherwise print a fraction.
      duration: Number.isFinite(Number(item.duration)) ? Math.round(Number(item.duration)) : null,
    };
  });
}

function handleError(err) {
  console.error(err);
}

function validatePlaylistData(playlistData) {
  if (!playlistData || typeof playlistData !== 'string') {
    throw new Error('Invalid playlist data');
  }
}

export async function getSortedMixes() {
  // Return cached result if available
  if (cachedMixes) {
    return cachedMixes;
  }

  const postFolders = getMixesFolders();

  const mixes = postFolders.map(async ({ filename, directory, playlist }) => {
    // Get raw content from file

    const markdownWithMetadata = fs
      .readFileSync(`content/mixes/${directory}/${filename}`)
      .toString();

    // Parse markdown, get frontmatter data, excerpt and content.
    const { data, excerpt, content } = matter(markdownWithMetadata);

    const frontmatter = {
      ...data,
      date: getFormattedDate(data.date),
    };

    // Remove .md file extension from post name
    const slug = filename.replace('.md', '');
    let formattedPlaylist = [];
    const playlistPath = `content/mixes/${directory}/${playlist}`;

    try {
      if (fs.existsSync(playlistPath)) {
        const rawContent = fs.readFileSync(playlistPath, 'utf8');

        // Validate the data
        validatePlaylistData(rawContent);

        const parser = new Parser();
        parser.push(rawContent);
        parser.end();

        if (parser.manifest.segments.length === 0) {
          console.error(`No segments found in ${directory} playlist`);
          throw new Error('Playlist is empty or incorrectly formatted');
        }

        formattedPlaylist = formatPlaylist(parser.manifest, directory);
      }
      // If m3u8 file doesn't exist, formattedPlaylist remains empty array
      // and fallback logic below will handle it
    } catch (err) {
      handleError(err);
      console.error(`Full error for ${directory}:`, err);
    }

    // If no m3u8 or m3u8 failed, try frontmatter tracklist
    if (formattedPlaylist.length === 0 && data.tracklist && Array.isArray(data.tracklist)) {
      formattedPlaylist = data.tracklist.map((track) => ({
        name: track.name || track.title || 'Unknown',
        singer: track.artist || track.singer || 'Unknown',
        musicSrc: '', // No audio file for Spotify-only playlists
        cover: `/${directory}/${directory}.jpg`,
        // Frontmatter tracklists carry no timings, so the shape stays uniform
        // with the m3u8 path rather than omitting the key.
        duration: null,
      }));
    }

    return {
      slug,
      frontmatter,
      excerpt,
      content,
      playlist: formattedPlaylist,
    };
  });

  const resolvedPosts = await Promise.all(mixes);

  const sortedMixes = resolvedPosts.sort((a, b) => {
    return new Date(b.frontmatter.date) - new Date(a.frontmatter.date);
  });

  // Cache the result for subsequent calls
  cachedMixes = sortedMixes;

  return sortedMixes;
}

export function getPostsSlugs() {
  const postFolders = getMixesFolders();

  const paths = postFolders.map(({ filename }) => ({
    params: {
      slug: filename.replace('.md', ''),
    },
  }));

  return paths;
}

export async function getPostBySlug(slug) {
  const mixes = await getSortedMixes();
  const postIndex = mixes.findIndex(({ slug: postSlug }) => postSlug === slug);
  const { frontmatter, content, excerpt, playlist, error } = mixes[postIndex];

  const previousPost = mixes[postIndex + 1];
  const nextPost = mixes[postIndex - 1];

  // Waveform peaks are attached here rather than during the shared parse,
  // because getSortedMixes also feeds the homepage and the search index, and
  // neither renders a player.
  // Which players a year can offer is derived from its own data rather than
  // declared, so the two cannot disagree. A year with audio gets the native
  // player, a year with a playlist id gets the embed, a year with both gets both.
  const players = {
    native: playlist.some((track) => track.musicSrc !== ''),
    spotify: Boolean(frontmatter.spotifyPlaylistId),
  };

  const matches = readSpotifyMatches(slug);
  const peaks = readPeaks(slug);
  const playlistWithPeaks = playlist.map((track, index) => ({
    ...track,
    peaks: peaks?.get(decodeFilename(track.musicSrc)) ?? null,
    // The sidecar is keyed positionally against this same tracklist, so a
    // reorder shows up as a mismatched index rather than a silent wrong match.
    spotifyUri: matches?.tracks?.[index]?.uri ?? null,
  }));

  // Null rather than zero when nothing has been matched yet: "none found" and
  // "never looked" must not render the same.
  const spotifyCoverage = matches
    ? {
        matched: playlistWithPeaks.filter((t) => t.spotifyUri).length,
        total: playlistWithPeaks.length,
      }
    : null;

  return {
    frontmatter,
    post: {
      // Seo derives both the canonical URL and the Article/MusicPlaylist schema
      // from this; without it every mix page canonicalises to the site root.
      slug,
      content,
      excerpt,
      playlist: playlistWithPeaks,
      players,
      spotifyCoverage,
      error: error || null, // Set error to null if undefined
    },
    previousPost,
    nextPost,
  };
}

export function clearCache() {
  cachedMixes = null;
}

export function getMixesFoldersExport() {
  return getMixesFolders();
}
