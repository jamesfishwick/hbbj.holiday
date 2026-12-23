// Pure helpers for the Discogs lookup. Separated from the CLI so the matching
// rules, which decide whose genres label a track, are testable offline.

import { splitTitle } from '../../../utils/mixes.mjs';
import { badgesForTags, isVerified, normalizeName } from './genres.mjs';

// Discogs files genres on releases, not artists, so the lookup is per track.
// Every #EXTINF line goes through the splitTitle the site renders with, so the
// key matches the title and artist a visitor sees.
export function tracksFromM3u8(text) {
  const tracks = [];
  for (const line of String(text ?? '').split(/\r\n|\r|\n/)) {
    if (!line.startsWith('#EXTINF:')) continue;
    const [name, artist] = splitTitle(line.slice(line.indexOf(',') + 1));
    if (name && artist && artist !== 'Unknown') tracks.push({ name, artist });
  }
  return tracks;
}

// A Spotify-only year keeps its tracklist in the frontmatter as name/artist
// pairs, with the list marker on the name line.
export function tracksFromFrontmatter(src) {
  const tracks = [];
  const re = /^\s+-\s+name:\s*["']?(.+?)["']?\s*\n\s+artist:\s*["']?(.+?)["']?\s*$/gm;
  for (const m of String(src ?? '').matchAll(re)) {
    tracks.push({ name: m[1].trim(), artist: m[2].trim() });
  }
  return tracks;
}

export const trackKey = ({ name, artist }) => `${name} - ${artist}`;

// A credit like "Little Esther & Mel Walker with Johnny Otis Orchestra" names
// several acts, and Discogs may file the record under any of them. The first
// act is the one the playlist leads with, so it is the fallback query.
const CREDIT_JOINER = /\s+(?:&|and|with|feat\.?|featuring|ft\.?|vs\.?)\s+|\s*,\s*|\s+\/\s+/i;

export function primaryArtist(artist) {
  return String(artist ?? '')
    .split(CREDIT_JOINER)[0]
    .trim();
}

const STOPWORDS = new Set(['the', 'and', 'his', 'her', 'orchestra', 'band', 'group']);

function significantTokens(name) {
  return normalizeName(name)
    .split(' ')
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

// Discogs titles a search result "Artist - Release" and marks name
// disambiguation with a "(2)" suffix and variations with a trailing "*".
export function resultArtist(title) {
  const [artist] = String(title ?? '').split(' - ');
  return artist
    .replace(/\s*\(\d+\)/g, '')
    .replace(/\*/g, '')
    .trim();
}

// A search returns its best guess, which can be a namesake or a cover. A result
// counts only when every significant word of the playlist's lead act appears in
// the release's artist credit, so "Davy Jones" never borrows Sharon Jones.
// Various-artists compilations carry no artist to check, and the search was
// already filtered to the track's artist, so they are accepted and ranked last.
export function isVerifiedResult(askedArtist, result) {
  const credit = resultArtist(result?.title);
  if (/^various$/i.test(credit)) return true;
  const have = new Set(significantTokens(credit));
  const want = significantTokens(primaryArtist(askedArtist));
  return want.length > 0 && want.every((t) => have.has(t));
}

const isCompilation = (result) =>
  /^various$/i.test(resultArtist(result?.title)) ||
  (result?.format ?? []).some((f) => /compilation/i.test(f));

// A compilation carries the genres of everything on it, so a Christmas
// sampler tagged "Pop, Rock, Funk / Soul" would label one doo-wop single with
// all three. The artist's own release is preferred whenever the search has one.
export function pickRelease(askedArtist, results) {
  const verified = (results ?? []).filter((r) => isVerifiedResult(askedArtist, r));
  const own = verified.find((r) => !isCompilation(r));
  const chosen = own ?? verified[0];
  if (!chosen) return null;
  return {
    id: chosen.id,
    title: chosen.title,
    year: chosen.year ?? null,
    compilation: !own,
    genres: chosen.genre ?? [],
    styles: chosen.style ?? [],
  };
}

// Styles are Discogs's fine-grained vocabulary ("Doo Wop", "Rhythm & Blues")
// and map onto the badges closely. Genres are fifteen broad shelves, and some
// name two badges at once ("Funk / Soul", "Folk, World, & Country"), so they are
// read only when no style maps to anything.
export function badgesForRelease(release) {
  if (!release) return [];
  const fromStyles = badgesForTags(release.styles ?? []);
  return fromStyles.length ? fromStyles : badgesForTags(release.genres ?? []);
}

// MusicBrainz goes first and Discogs fills the gaps, so a year whose artists
// MusicBrainz already labels keeps its badges, and the tracks MusicBrainz
// cannot verify (compound credits, namesakes, untagged artists) get Discogs's
// release genres. A badge still needs two tracks behind it, for the same
// reason badgesForYear asks for two artists.
export function badgesForTracks(tracks, mbCache, discogsCache, minTracks = 2) {
  const counts = new Map();
  const sources = { musicbrainz: 0, discogs: 0 };
  for (const track of tracks) {
    const mb = mbCache.artists?.[track.artist];
    let badges = mb?.looked && isVerified(track.artist, mb.matched) ? badgesForTags(mb.tags) : [];
    if (badges.length) sources.musicbrainz += 1;
    else {
      badges = badgesForRelease(discogsCache.tracks?.[trackKey(track)]?.release);
      if (badges.length) sources.discogs += 1;
    }
    for (const b of badges) counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  const ranked = [...counts.entries()]
    .filter(([, n]) => n >= minTracks)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    badges: ranked.slice(0, 6).map(([b]) => b),
    ranked,
    covered: sources.musicbrainz + sources.discogs,
    sources,
  };
}
