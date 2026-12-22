// The early years carry a placeholder like "HBBJ 2006" as their description.
// Search results and link previews show that string verbatim, so those years
// get a description built from their tracklist instead. A real description,
// however short, is the author's and is left alone.
const PLACEHOLDER_DESCRIPTION = /^\s*(hbbj\s+\d{4})?\s*$/i;

// Enough names to say what the mix sounds like without running past the
// length a search result shows.
const ARTISTS_NAMED = 4;

export function mixTitle(year) {
  return `${year} Christmas Mix`;
}

export function mixDescription({ year, description, playlist }) {
  if (!PLACEHOLDER_DESCRIPTION.test(description ?? '')) return description;

  const tracks = Array.isArray(playlist) ? playlist : [];
  const artists = [
    ...new Set(
      tracks.map((t) => (t.singer || '').trim()).filter((name) => name && name !== 'Unknown')
    ),
  ];
  if (artists.length === 0) {
    return `The ${year} Happy Birthday Baby Jesus Christmas mix.`;
  }

  const named = artists.slice(0, ARTISTS_NAMED);
  const list =
    artists.length > named.length
      ? `${named.join(', ')} and more`
      : named.length === 1
        ? named[0]
        : `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`;
  return `The ${year} Happy Birthday Baby Jesus Christmas mix: ${tracks.length} tracks from ${list}.`;
}
