// Look up every track's release on Discogs and cache its genres and styles.
//
//   node --env-file=.env scripts/genres/fetch-discogs-genres.mjs            # fill the cache
//   node --env-file=.env scripts/genres/fetch-discogs-genres.mjs --refetch  # ignore the cache
//   node --env-file=.env scripts/genres/fetch-discogs-genres.mjs 2014       # one year
//
// MusicBrainz tags artists with free text and leaves the obscure ones bare,
// and this collection is mostly obscure: 78s, private pressings, one-off
// singles. Discogs catalogues exactly those, under a fixed genre and style
// vocabulary, but files it on releases rather than artists, so this asks about
// each track. It writes only content/discogs-genres.json. The badges are still
// written by fetch-artist-genres.mjs, which reads this cache to fill the
// tracks MusicBrainz cannot label.
//
// Discogs search needs credentials from Settings > Developers on discogs.com:
// an application's consumer key and secret (DISCOGS_CONSUMER_KEY and
// DISCOGS_CONSUMER_SECRET), or a personal access token (DISCOGS_TOKEN).

import fs from 'node:fs';
import path from 'node:path';

import {
  creditActs,
  pickRelease,
  primaryArtist,
  searchTitle,
  trackKey,
  tracksFromFrontmatter,
  tracksFromM3u8,
} from './lib/discogs.mjs';

const MIXES_DIR = 'content/mixes';
const CACHE_PATH = 'content/discogs-genres.json';
const USER_AGENT = 'hbbj.holiday/1.0 +https://hbbj.holiday';
const SEARCH_URL = 'https://api.discogs.com/database/search';

// An authenticated client gets a per-minute allowance and Discogs reports what
// is left on every response, so the pacing follows that header instead of a
// guessed interval. The floor spacing keeps a full allowance from being spent
// in one burst.
const MIN_SPACING_MS = 1100;
const WINDOW_MS = 60_000;
const MAX_RETRIES = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readCache() {
  if (!fs.existsSync(CACHE_PATH)) return { tracks: {} };
  try {
    return { tracks: JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')).tracks ?? {} };
  } catch (err) {
    // Starting over would silently re-spend the whole allowance, so this stops
    // and leaves the choice to whoever runs it.
    console.error(`${CACHE_PATH}: unreadable (${err.message}); fix or delete it, then re-run`);
    process.exit(1);
  }
}

function writeCache(cache) {
  // Sorted keys keep the committed file's diff to the tracks that changed.
  const tracks = Object.fromEntries(
    Object.entries(cache.tracks).sort(([a], [b]) => a.localeCompare(b))
  );
  fs.writeFileSync(CACHE_PATH, `${JSON.stringify({ tracks }, null, 2)}\n`);
}

function tracksByYear(only) {
  const years = fs
    .readdirSync(MIXES_DIR)
    .filter((d) => /^\d{4}$/.test(d) && (!only || d === only))
    .sort();
  const out = new Map();
  for (const year of years) {
    const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
    const md = path.join(MIXES_DIR, year, `${year}.md`);
    if (!fs.existsSync(md)) continue;
    let tracks = fs.existsSync(m3u8) ? tracksFromM3u8(fs.readFileSync(m3u8, 'utf8')) : [];
    if (!tracks.length) tracks = tracksFromFrontmatter(fs.readFileSync(md, 'utf8'));
    out.set(year, tracks);
  }
  return out;
}

let nextAllowedAt = 0;

// A consumer key and secret go in the Authorization header. A personal token
// goes in the query string, the form the maintained Python client sends.
function credentials() {
  const {
    DISCOGS_CONSUMER_KEY: key,
    DISCOGS_CONSUMER_SECRET: secret,
    DISCOGS_TOKEN: token,
  } = process.env;
  if (key && secret) return { headers: { Authorization: `Discogs key=${key}, secret=${secret}` } };
  if (token) return { query: { token } };
  return null;
}

async function search(auth, params) {
  const url = new URL(SEARCH_URL);
  const query = { ...params, type: 'release', per_page: '10', ...auth.query };
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const wait = nextAllowedAt - Date.now();
    if (wait > 0) await sleep(wait);
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...auth.headers } });
    const remaining = Number(res.headers.get('x-discogs-ratelimit-remaining'));
    // With the allowance spent, the next request waits out the window rather
    // than drawing a 429.
    nextAllowedAt = Date.now() + (remaining === 0 ? WINDOW_MS : MIN_SPACING_MS);
    if (res.ok) return { ok: true, results: (await res.json()).results ?? [] };
    if (res.status === 401) {
      throw new Error(
        'Discogs refused the credentials (HTTP 401); check the DISCOGS_ values in .env'
      );
    }
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
      nextAllowedAt = Date.now() + WINDOW_MS;
      continue;
    }
    return { ok: false, error: `HTTP ${res.status}` };
  }
  return { ok: false, error: 'retries exhausted' };
}

// The full credit is asked first. A compound credit can miss there, and
// Discogs may file the record under any act in it, so each act is tried in
// turn. A free-text query comes last, and pickRelease still holds whatever it
// returns to the artist check.
async function lookupTrack(auth, track) {
  const title = searchTitle(track.name) || track.name;
  const attempts = [{ artist: track.artist, track: title }];
  for (const act of creditActs(track.artist)) {
    if (act !== track.artist) attempts.push({ artist: act, track: title });
  }
  attempts.push({ q: `${primaryArtist(track.artist)} ${title}` });
  for (const params of attempts) {
    const res = await search(auth, params);
    if (!res.ok) return { looked: false, error: res.error };
    const release = pickRelease(track.artist, res.results);
    if (release) return { looked: true, query: params, release };
  }
  return { looked: true, release: null };
}

async function main() {
  const auth = credentials();
  if (!auth) {
    console.error('No Discogs credentials. Under Settings > Developers on discogs.com, either');
    console.error('register an application and set DISCOGS_CONSUMER_KEY and');
    console.error('DISCOGS_CONSUMER_SECRET, or generate a token and set DISCOGS_TOKEN, in .env.');
    process.exit(1);
  }
  const refetch = process.argv.includes('--refetch');
  const only = process.argv.slice(2).find((a) => /^\d{4}$/.test(a));
  const cache = readCache();

  const wanted = new Map();
  for (const tracks of tracksByYear(only).values()) {
    for (const t of tracks) wanted.set(trackKey(t), t);
  }
  const missing = [...wanted.entries()].filter(([k]) => refetch || !cache.tracks[k]?.looked);
  console.log(`${wanted.size} tracks, ${missing.length} to look up`);

  let failures = 0;
  let found = 0;
  for (const [i, [key, track]] of missing.entries()) {
    const entry = await lookupTrack(auth, track);
    cache.tracks[key] = entry;
    if (!entry.looked) failures += 1;
    if (entry.release) found += 1;
    // Written after every track, so an interrupted run keeps what it paid for.
    writeCache(cache);
    if (i % 25 === 0 || i === missing.length - 1) {
      console.log(`  ${i + 1}/${missing.length} looked up, ${found} found`);
    }
  }
  if (failures) {
    console.error(`${failures} lookup(s) did not complete and stay uncached; re-run to retry`);
    process.exit(1);
  }
}

const isMain = process.argv[1]?.endsWith('fetch-discogs-genres.mjs');
if (isMain) {
  await main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
