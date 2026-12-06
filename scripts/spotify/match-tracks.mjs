// Match each mix track against Spotify's catalogue and record the result in a
// per-year sidecar, so the site can say which tracks the streaming version is
// missing without calling Spotify at build or render time.
//
// Read-only against Spotify. It creates nothing on the account and never writes
// to a tracklist: the m3u8 files stay the only source of track order.
//
//   node --env-file=.env scripts/spotify/match-tracks.mjs          # every year
//   node --env-file=.env scripts/spotify/match-tracks.mjs 2006     # one year
//   node --env-file=.env scripts/spotify/match-tracks.mjs --report # review misses
//
// Writes content/mixes/<year>/spotify.json. Re-running is safe and overwrites.

import fs from 'node:fs';
import path from 'node:path';
import { cleanTitle, confidenceFor, scoreCandidate } from './lib/match.mjs';

const MIXES_DIR = 'content/mixes';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SEARCH_URL = 'https://api.spotify.com/v1/search';

// Spotify rejects bursts. One request every 350ms finishes 380 tracks in a few
// minutes and stays well inside the limit.
const REQUEST_SPACING_MS = 350;

// Spotify answers an exhausted daily quota with a Retry-After of many hours.
// Waiting it out looks identical to a hung script, so anything beyond a short
// pause stops the run instead. Development-mode apps hit this at a few hundred
// requests; the already-written sidecars are kept and the run resumes later.
const MAX_RETRY_WAIT_MS = 60_000;

// Bumped whenever scoring changes meaning. A sidecar written by an older
// version is stale and gets re-matched, so a change to the rules reaches the
// committed data without a blanket --force that also re-spends quota on years
// already scored by the current one.
const SCORER_VERSION = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class QuotaExhausted extends Error {}

function credentials() {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) {
    // Fail loudly rather than swallowing it: this script runs twice a year and a
    // silent credential failure looks identical to a catalogue miss.
    console.error('Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET.');
    console.error('Put them in .env and run:');
    console.error('  node --env-file=.env scripts/spotify/match-tracks.mjs');
    process.exit(1);
  }
  return { id, secret };
}

async function clientCredentialsToken() {
  const { id, secret } = credentials();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) {
    throw new Error(`token request failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()).access_token;
}

async function searchTracks(token, query) {
  const url = `${SEARCH_URL}?${new URLSearchParams({ q: query, type: 'track', limit: '8' })}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (res.status === 429) {
    const wait = Number(res.headers.get('Retry-After') || 2) * 1000;
    if (wait > MAX_RETRY_WAIT_MS) {
      // The window is rolling rather than daily, so name the clock time: "later"
      // sent one re-run straight back into the same refusal.
      const readyAt = new Date(Date.now() + wait);
      throw new QuotaExhausted(
        `Spotify returned QUOTA_EXCEEDED and asked to wait until ${readyAt.toLocaleString()}. ` +
          'A development-mode app has a low daily cap, and a full pass spends about ' +
          '1,100 searches. Sidecars already written are kept, so re-running after that ' +
          'time picks up only the years still missing.'
      );
    }
    console.error(`  rate limited, waiting ${Math.round(wait / 1000)}s`);
    await sleep(wait);
    return searchTracks(token, query);
  }
  if (!res.ok) throw new Error(`search failed: ${res.status}`);
  return (await res.json()).tracks?.items ?? [];
}

async function matchTrack(token, track) {
  const title = cleanTitle(track.name);
  const artist = cleanTitle(track.artist);

  const queries = [
    `track:"${title}" artist:"${artist}"`,
    `track:"${artist}" artist:"${title}"`,
    `${title} ${artist}`,
  ];

  let best = null;
  let bestScore = 0;
  let used = null;

  for (const q of queries) {
    const items = await searchTracks(token, q);
    await sleep(REQUEST_SPACING_MS);
    for (const item of items) {
      const score = scoreCandidate(item, { ...track, name: title, artist });
      if (score > bestScore) {
        bestScore = score;
        best = item;
        used = q;
      }
    }
    if (bestScore >= 0.85) break;
  }

  const confidence = confidenceFor(bestScore);
  const score = Number(bestScore.toFixed(3));
  if (confidence === 'missing' || best === null) {
    return { uri: null, confidence: 'missing', query: used, score };
  }

  const found = {
    name: best.name,
    artist: best.artists.map((a) => a.name).join(', '),
    durationMs: best.duration_ms,
  };

  // A weak match is worse than none: it reads as coverage and would put the
  // wrong recording in a playlist. "Welcome Christmas" by Califone scored 0.5
  // against a Walk off the Earth song of the same name. So the candidate is
  // recorded for review but uri stays null until a person promotes it.
  if (confidence === 'weak') {
    return { uri: null, candidate: { uri: best.uri, ...found }, confidence, query: used, score };
  }

  return { uri: best.uri, ...found, confidence, query: used, score };
}

// Read a year's tracks the same way the site does, so the sidecar lines up with
// the rendered tracklist index for index.
function tracksForYear(year) {
  const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
  if (fs.existsSync(m3u8)) {
    const out = [];
    for (const line of fs.readFileSync(m3u8, 'utf8').split(/\r\n|\r|\n/)) {
      const m = /^#EXTINF:([0-9.]+),(.*)$/.exec(line);
      if (m === null) continue;
      const title = m[2];
      const idx = title.lastIndexOf(' - ');
      out.push({
        name: idx === -1 ? title.trim() : title.slice(0, idx).trim(),
        artist:
          idx === -1
            ? ''
            : title
                .slice(idx + 3)
                .replace(/\s*-\s*$/, '')
                .trim(),
        duration: Math.round(Number(m[1])),
      });
    }
    return out;
  }

  const md = path.join(MIXES_DIR, year, `${year}.md`);
  if (!fs.existsSync(md)) return [];
  const body = fs.readFileSync(md, 'utf8');
  const fm = /^---\n([\s\S]*?)\n---/.exec(body);
  if (fm === null) return [];
  const re = /^\s*-\s+name:\s*"?(.+?)"?\s*$\n\s*artist:\s*"?(.+?)"?\s*$/gm;
  return [...fm[1].matchAll(re)].map((m) => ({
    name: m[1],
    artist: m[2],
    duration: null,
  }));
}

function readSidecar(year) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function playlistIdFor(year) {
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  if (!fs.existsSync(md)) return null;
  const m = /^spotifyPlaylistId:\s*"?([A-Za-z0-9]+)"?/m.exec(fs.readFileSync(md, 'utf8'));
  return m === null ? null : m[1];
}

function report() {
  const years = fs
    .readdirSync(MIXES_DIR)
    .filter((d) => d.startsWith('.') === false)
    .sort();
  let total = 0;
  let needsReview = 0;
  for (const year of years) {
    const p = path.join(MIXES_DIR, year, 'spotify.json');
    if (fs.existsSync(p) === false) continue;
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    const rows = data.tracks.filter((t) => t.confidence === 'weak' || t.confidence === 'missing');
    total += data.tracks.length;
    needsReview += rows.length;
    if (rows.length === 0) continue;
    console.log(`\n${year}: ${rows.length} of ${data.tracks.length} need a look`);
    for (const r of rows) {
      console.log(`  [${r.confidence}] ${r.source.name} - ${r.source.artist}`);
      const guess = r.candidate ?? (r.uri ? r : null);
      if (guess) console.log(`      best guess: ${guess.name} - ${guess.artist}  (${r.score})`);
      if (r.candidate) console.log(`      promote with: "uri": "${r.candidate.uri}"`);
    }
  }
  console.log(`\n${needsReview} of ${total} tracks need review.`);
}

const args = process.argv.slice(2);
if (args.includes('--report')) {
  report();
} else if (args.includes('--list')) {
  // Reads the tracklists and prints what would be searched. Needs no
  // credentials, so the parsing half stays checkable on its own.
  const only = args.find((a) => a.startsWith('--') === false);
  const years = only
    ? [only]
    : fs
        .readdirSync(MIXES_DIR)
        .filter((d) => d.startsWith('.') === false)
        .sort();
  for (const year of years) {
    const tracks = tracksForYear(year);
    if (tracks.length === 0) continue;
    console.log(`${year}: ${tracks.length} tracks, playlist ${playlistIdFor(year) ?? 'none'}`);
    for (const t of tracks.slice(0, 2)) {
      console.log(
        `   ${JSON.stringify(cleanTitle(t.name))} by ${JSON.stringify(t.artist)} [${t.duration ?? '-'}s]`
      );
    }
  }
} else {
  const requested = args.find((a) => a.startsWith('--') === false);
  const years = requested
    ? [requested]
    : fs
        .readdirSync(MIXES_DIR)
        .filter((d) => d.startsWith('.') === false)
        .sort();

  const token = await clientCredentialsToken();

  // One handler for the whole run: a quota stop is an expected outcome, and the
  // sidecars written before it are valid and already on disk.
  process.on('uncaughtException', (err) => {
    if (err instanceof QuotaExhausted) {
      console.error(`\n${err.message}`);
      process.exit(2);
    }
    throw err;
  });

  const force = args.includes('--force');
  for (const year of years) {
    const tracks = tracksForYear(year);
    if (tracks.length === 0) continue;

    // Resume rather than restart, because a repeat run spends quota the first
    // run already paid for. A sidecar from an older scorer is not done.
    const existing = readSidecar(year);
    if (!force && existing?.scorer === SCORER_VERSION) {
      console.log(`${year}: already matched, skipping (--force to redo)`);
      continue;
    }
    if (!force && existing) {
      console.log(`${year}: scored by an older rule, re-matching`);
    }

    // A promotion is a human decision about a specific recording. Re-running the
    // matcher must not silently throw those away, so they are carried across.
    const promoted = new Map();
    for (const row of existing?.tracks ?? []) {
      if (row.confidence === 'promoted') promoted.set(row.index, row);
    }

    process.stdout.write(`${year}: ${tracks.length} tracks `);
    const matched = [];
    for (const [index, track] of tracks.entries()) {
      const kept = promoted.get(index);
      if (kept) {
        matched.push(kept);
        process.stdout.write('P');
        continue;
      }
      const result = await matchTrack(token, track);
      matched.push({ index, source: { name: track.name, artist: track.artist }, ...result });
      process.stdout.write(result.uri ? '.' : 'x');
    }

    const found = matched.filter((m) => m.uri).length;
    const out = {
      playlistId: playlistIdFor(year),
      scorer: SCORER_VERSION,
      matchedAt: new Date().toISOString().slice(0, 10),
      generatedBy: 'scripts/spotify/match-tracks.mjs',
      matched: found,
      total: matched.length,
      tracks: matched,
    };
    fs.writeFileSync(
      path.join(MIXES_DIR, year, 'spotify.json'),
      `${JSON.stringify(out, null, 2)}\n`
    );
    console.log(` -> ${found}/${matched.length} on Spotify`);
  }

  console.log('\nReview the weak and missing matches before creating any playlist:');
  console.log('  node scripts/spotify/match-tracks.mjs --report');
}
