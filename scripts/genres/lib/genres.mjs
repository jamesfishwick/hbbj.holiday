// Pure genre mapping and disambiguation for the fetch CLI. Separated from the
// script so the part most likely to regress can be tested without a network call.

import { splitTitle } from '../../../utils/mixes.mjs';

// MusicBrainz tags are free text, so the lexicon maps what artists are actually
// tagged with onto the badge vocabulary the site already uses. Order matters:
// the first entry whose pattern matches a tag wins, which puts the compounds
// ahead of the words they contain.
export const LEXICON = [
  [/\bdoo[- ]?wop\b/, 'DOO-WOP'],
  [/\bgirl group\b/, 'GIRL GROUP'],
  [/\bnew wave\b/, 'NEW WAVE'],
  [/\bhip[- ]?hop\b|\brap\b/, 'HIP HOP'],
  [/\brockabilly\b/, 'ROCKABILLY'],
  [/\bpsychedelic\b|\bpsych\b/, 'PSYCH'],
  [/\bgarage\b/, 'GARAGE'],
  [/\bpunk\b/, 'PUNK'],
  // Not the 'rock and indie' bucket, which is a catalogue heading rather than
  // a genre and sits on plenty of artists nobody would file under indie.
  [/(?<!rock and )\bindie\b/, 'INDIE'],
  [/\bexotica\b/, 'EXOTICA'],
  [/\bbluegrass\b/, 'BLUEGRASS'],
  [/\bamericana\b|\bfolk\b/, 'FOLK'],
  [/\bgospel\b|\bspiritual\b/, 'GOSPEL'],
  [/\brhythm (and|&) blues\b|\br&b\b|\brnb\b/, 'R&B'],
  // Not the blues inside 'rhythm and blues' or 'rhythm & blues', both of which
  // appear in the tag data and belong to the entry above.
  [/(?<!rhythm and )(?<!rhythm & )\bblues\b/, 'BLUES'],
  [/\bsoul\b/, 'SOUL'],
  [/\bfunk\b/, 'FUNK'],
  [/\bdisco\b/, 'DISCO'],
  [/\bsurf\b/, 'SURF'],
  [/\bjazz\b|\bswing\b|\bbig band\b/, 'JAZZ'],
  [/\bcountry\b|\bhonky[- ]?tonk\b/, 'COUNTRY'],
  [/\breggae\b|\bska\b|\brocksteady\b/, 'REGGAE'],
  [/\bcumbia\b/, 'CUMBIA'],
  [/\brumba\b|\bmambo\b/, 'RUMBA'],
  [/\bafrobeat\b|\bhighlife\b/, 'AFROBEAT'],
  [/\bhouse\b/, 'HOUSE'],
  [/\btechno\b/, 'TECHNO'],
  [/\bambient\b/, 'AMBIENT'],
  [/\belectronic\b|\belectro\b|\bsynth\b/, 'ELECTRO'],
  [/\blounge\b|\beasy listening\b/, 'LOUNGE'],
  [/\bnovelty\b|\bcomedy\b/, 'NOVELTY'],
];

// MusicBrainz search returns the best match, not an exact one, so an artist
// lookup can land on a namesake or a cover version. A match is only trusted when
// its normalised name equals the name that was asked for; anything else has its
// tags ignored rather than labelling a year with another artist's genres.
export function normalizeName(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isVerified(asked, matched) {
  return normalizeName(asked) === normalizeName(matched);
}

export function badgesForTags(tags) {
  const out = [];
  for (const [pattern, badge] of LEXICON) {
    if (out.includes(badge)) continue;
    if (tags.some((t) => pattern.test(t.toLowerCase()))) out.push(badge);
  }
  return out;
}

// Matches the site's MAX_BADGES. A shorter line cut genres that two or more
// tracks earned, on years whose description left slots empty.
export const MAX_GENRES = 10;

// A badge earns its place by describing more than one record, which keeps a
// single oddly tagged artist from labelling a whole year.
export function badgesForYear(artistNames, cache, minArtists = 2) {
  const counts = new Map();
  let covered = 0;
  for (const name of artistNames) {
    const entry = cache.artists[name];
    if (!entry?.looked) continue;
    if (!isVerified(name, entry.matched)) continue;
    const badges = badgesForTags(entry.tags);
    if (badges.length) covered += 1;
    for (const b of badges) counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  const ranked = [...counts.entries()]
    .filter(([, n]) => n >= minArtists)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { badges: ranked.slice(0, MAX_GENRES).map(([b]) => b), ranked, covered };
}

// The artist on every #EXTINF line, split by the same splitTitle the site renders
// with, so the genre lookup asks about exactly the name a visitor sees.
export function artistsFromM3u8(text) {
  const names = [];
  for (const line of String(text ?? '').split(/\r\n|\r|\n/)) {
    if (!line.startsWith('#EXTINF:')) continue;
    const [, artist] = splitTitle(line.slice(line.indexOf(',') + 1));
    if (artist && artist !== 'Unknown') names.push(artist);
  }
  return names;
}

// A Spotify-only year keeps its artists in the frontmatter tracklist, where the
// list marker sits on the name line and artist is the line under it.
export function artistsFromFrontmatter(src) {
  const names = [];
  for (const m of String(src ?? '').matchAll(/^\s+artist:\s*["']?(.+?)["']?\s*$/gm)) {
    names.push(m[1].trim());
  }
  return names;
}
