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

// An EXTINF title reads "Song - Artist", and hyphens occur inside both halves
// (Centro-matic, Re-Recorded Version, Eek-A-Mouse), so splitting on every
// hyphen drops whatever follows the second one. The greedy group matches the
// last separator instead, which also keeps a remix suffix with the song where
// a title carries two.
const TITLE_AND_ARTIST = /^(.*)\s+-\s+(.*)$/;

function formatPlaylist(playlist, directory) {
  return playlist.segments.map((item) => {
    const title = typeof item.title === 'string' ? item.title : '';
    const parts = TITLE_AND_ARTIST.exec(title);

    return {
      name: parts ? parts[1].trim() : title.trim() || 'Unknown',
      // Some titles were exported with a dangling hyphen after the artist.
      // Taking a fixed field index used to discard it; this keeps doing so,
      // since no artist ends in a separator.
      singer: parts ? parts[2].trim().replace(/\s*-$/, '').trim() : 'Unknown',
      // The component renders a duration when one is present. EXTINF carries
      // it for every segment, and a fractional value would reach the minutes
      // and seconds arithmetic unrounded.
      duration: Number.isFinite(item.duration) ? Math.round(item.duration) : undefined,
      musicSrc: `/${directory}/${item.uri.split('/').pop()}`,
      cover: `/${directory}/${directory}.jpg`,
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

  return {
    frontmatter,
    post: {
      content,
      excerpt,
      playlist,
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
