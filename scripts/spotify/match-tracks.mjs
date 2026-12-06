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

const MIXES_DIR = 'content/mixes';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SEARCH_URL = 'https://api.spotify.com/v1/search';

// Spotify rejects bursts. One request every 350ms finishes 380 tracks in a few
// minutes and stays well inside the limit.
const REQUEST_SPACING_MS = 350;

// A duration within this many seconds of the m3u8 value is treated as the same
// recording. It is the single best discriminator for this catalogue, where a
// title like "Silent Night" returns hundreds of unrelated results.
const DURATION_TOLERANCE_S = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

// Titles carry provenance the catalogue does not: YouTube ids from the 2023
// rips, remaster years, and "(Official Lyric Video)".
function cleanTitle(raw) {
  return String(raw)
    .replace(/\[[A-Za-z0-9_-]{11}\]/g, '')
    .replace(/\((?:official\s+)?(?:lyric\s+)?(?:music\s+)?video\)/gi, '')
    .replace(/-\s*\d{4}\s+(?:digital\s+)?remaster(?:ed)?/gi, '')
    .replace(/\(\d{4}\s+remaster(?:ed)?\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function norm(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a, b) {
  const x = new Set(norm(a).split(' ').filter(Boolean));
  const y = new Set(norm(b).split(' ').filter(Boolean));
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / Math.max(x.size, y.size);
}

// Score a candidate against the track both ways round, because a handful of
// m3u8 entries carry the artist and title the other way about.
function scoreCandidate(candidate, track) {
  const artists = candidate.artists.map((a) => a.name).join(' ');
  const straight = tokenOverlap(candidate.name, track.name) + tokenOverlap(artists, track.artist);
  const reversed = tokenOverlap(candidate.name, track.artist) + tokenOverlap(artists, track.name);
  let score = Math.max(straight, reversed) / 2;

  if (Number.isFinite(track.duration) && track.duration > 0) {
    const delta = Math.abs(candidate.duration_ms / 1000 - track.duration);
    if (delta <= DURATION_TOLERANCE_S) score += 0.25;
    else if (delta > 30) score -= 0.15;
  }
  return score;
}

function confidenceFor(score) {
  if (score >= 0.85) return 'exact';
  if (score >= 0.6) return 'likely';
  if (score >= 0.35) return 'weak';
  return 'missing';
}

async function searchTracks(token, query) {
  const url = `${SEARCH_URL}?${new URLSearchParams({ q: query, type: 'track', limit: '8' })}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (res.status === 429) {
    const wait = Number(res.headers.get('Retry-After') || 2) * 1000;
    console.error(`  rate limited, waiting ${wait}ms`);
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
  if (confidence === 'missing' || best === null) {
    return { uri: null, confidence: 'missing', query: used, score: Number(bestScore.toFixed(3)) };
  }
  return {
    uri: best.uri,
    name: best.name,
    artist: best.artists.map((a) => a.name).join(', '),
    durationMs: best.duration_ms,
    confidence,
    query: used,
    score: Number(bestScore.toFixed(3)),
  };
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
      if (r.uri) console.log(`      best guess: ${r.name} - ${r.artist}  (${r.score})`);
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

  for (const year of years) {
    const tracks = tracksForYear(year);
    if (tracks.length === 0) continue;

    process.stdout.write(`${year}: ${tracks.length} tracks `);
    const matched = [];
    for (const [index, track] of tracks.entries()) {
      const result = await matchTrack(token, track);
      matched.push({ index, source: { name: track.name, artist: track.artist }, ...result });
      process.stdout.write(result.uri ? '.' : 'x');
    }

    const found = matched.filter((m) => m.uri).length;
    const out = {
      playlistId: playlistIdFor(year),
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
