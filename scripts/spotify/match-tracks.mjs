// Match each mix track against Spotify's catalogue and record the result in a
// per-year sidecar, so the site can say which tracks the streaming version is
// missing without calling Spotify at build or render time.
//
// Read-only against Spotify. It creates nothing on the account and never writes
// to a tracklist: the m3u8 files stay the only source of track order.
//
//   node --env-file=.env scripts/spotify/match-tracks.mjs               # every year
//   node --env-file=.env scripts/spotify/match-tracks.mjs 2006          # one year
//   node --env-file=.env scripts/spotify/match-tracks.mjs --force       # ignore resume
//   node --env-file=.env scripts/spotify/match-tracks.mjs --list        # no network
//   node --env-file=.env scripts/spotify/match-tracks.mjs --report      # review misses
//   node scripts/spotify/match-tracks.mjs --promote 2006 2 <uri>        # accept one row
//   node scripts/spotify/match-tracks.mjs --reject 2006 2               # refuse one row
//
// Writes content/mixes/<year>/spotify.json. Re-running RESUMES rather than
// overwriting: a year whose sidecar already carries the current SCORER_VERSION is
// skipped, a year scored by an older rule is re-matched, and rows a person has
// promoted are carried across either way. --force overrides the skip.
//
// The corpus is 456 tracks: 380 #EXTINF entries across the 15 m3u8 years, plus 76
// read out of the frontmatter tracklists for 2022, 2024 and 2025. At up to three
// queries per track a full pass spends about 1,100 searches, which is more than a
// development-mode app gets in one rolling 24-hour window.
//
// This runs unattended. scripts/spotify/nightly-match.sh drives it from a
// LaunchAgent every night until every year is current, so a failure here reaches
// nobody in real time and has to be loud in the log and non-zero on exit.

import fs from 'node:fs';
import path from 'node:path';
// The site's own splitter, imported rather than reimplemented. A local
// lastIndexOf(' - ') disagreed with it on two of the 380 #EXTINF entries, and on
// 2020 that sent the whole "title - artist" string as the track name with an
// empty artist, which routed down the artist-less scoring path.
import { splitTitle } from '../../utils/mixes.mjs';
import { cleanTitle, confidenceFor, scoreCandidate } from './lib/match.mjs';

const MIXES_DIR = 'content/mixes';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SEARCH_URL = 'https://api.spotify.com/v1/search';

// Spotify rejects bursts. One request every 350ms finishes 380 tracks in a few
// minutes and stays well inside the limit.
const REQUEST_SPACING_MS = 350;

// Spotify answers an exhausted quota with a Retry-After of many hours. Waiting
// it out looks identical to a hung script, so anything beyond a short pause stops
// the run instead. Development-mode apps hit this at a few hundred requests, and
// the already-written sidecars are kept so the run resumes later.
const MAX_RETRY_WAIT_MS = 60_000;

// A per-wait ceiling alone does not bound anything: a persistent SHORT
// Retry-After, which is what sustained rate limiting looks like, recurses
// forever under it. These bound the retries for one query and the total time
// spent waiting on them, because an unattended run that never returns blocks
// every following night as well.
const MAX_RETRIES_PER_QUERY = 5;
const MAX_CUMULATIVE_WAIT_MS = 5 * 60_000;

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
    // Fail loudly rather than swallowing it. This runs unattended from a
    // LaunchAgent, and a silent credential failure looks identical to a
    // catalogue miss in the log nobody reads live.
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
  let waited = 0;

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

    if (res.status !== 429) {
      if (!res.ok) throw new Error(`search failed: ${res.status}`);
      return (await res.json()).tracks?.items ?? [];
    }

    const wait = Number(res.headers.get('Retry-After') || 2) * 1000;
    if (wait > MAX_RETRY_WAIT_MS) {
      // The window is rolling and not a midnight reset, so name the clock time.
      // Saying "later" sent one re-run straight back into the same refusal.
      const readyAt = new Date(Date.now() + wait);
      throw new QuotaExhausted(
        `Spotify returned QUOTA_EXCEEDED and asked to wait until ${readyAt.toLocaleString()}. ` +
          'A development-mode app gets a few hundred searches per rolling 24-hour ' +
          'window, and a full pass over the 456-track corpus spends about 1,100. ' +
          'Sidecars already written are kept, so a run after that clock time picks ' +
          'up only the years still missing.'
      );
    }
    if (attempt >= MAX_RETRIES_PER_QUERY || waited + wait > MAX_CUMULATIVE_WAIT_MS) {
      throw new QuotaExhausted(
        `Spotify rate limited the same query ${attempt + 1} time(s), asking for ` +
          `${Math.round(wait / 1000)}s each. Gave up after ${Math.round(waited / 1000)}s ` +
          'of waiting instead of retrying indefinitely, because this runs unattended ' +
          'and a wedged process blocks every following night. Sidecars already ' +
          'written are kept.'
      );
    }
    console.error(`  rate limited, waiting ${Math.round(wait / 1000)}s (attempt ${attempt + 1})`);
    await sleep(wait);
    waited += wait;
  }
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

// Read a year's tracks through the site's own splitTitle, so the sidecar lines up
// with the rendered tracklist index for index and the two cannot drift.
function tracksForYear(year) {
  const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
  if (fs.existsSync(m3u8)) {
    const out = [];
    for (const line of fs.readFileSync(m3u8, 'utf8').split(/\r\n|\r|\n/)) {
      const m = /^#EXTINF:([0-9.]+),(.*)$/.exec(line);
      if (m === null) continue;
      const [name, artist] = splitTitle(m[2]);
      out.push({
        name,
        // splitTitle reports an absent artist as 'Unknown', which is right for a
        // rendered tracklist and wrong as a search term.
        artist: artist === 'Unknown' ? '' : artist,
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

// Returns { data } on success, { unreadable: true } when the file exists but
// cannot be parsed. The two must not share a return value: the promotions a
// person made by hand are carried across a re-match from this data, so a silent
// null here throws every one of them away and prints nothing.
function readSidecar(year) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) return { data: null };
  try {
    return { data: JSON.parse(fs.readFileSync(p, 'utf8')) };
  } catch (err) {
    console.error(`${p}: unreadable (${err.message})`);
    return { data: null, unreadable: true };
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
  // Years with no sidecar used to be skipped before the counters, so they
  // reached neither numerator nor denominator and a run before any matching
  // printed "0 of 0 tracks need review", which is what a clean bill of health
  // looks like. This is the gate a person is pointed at before publishing.
  const unmatched = [];
  const stale = [];
  const unreadableYears = [];
  for (const year of years) {
    const p = path.join(MIXES_DIR, year, 'spotify.json');
    if (fs.existsSync(p) === false) {
      if (tracksForYear(year).length > 0) unmatched.push(year);
      continue;
    }
    // Through readSidecar, so the gate a person is pointed at before publishing
    // names an unreadable file instead of dying on it.
    const { data, unreadable } = readSidecar(year);
    if (unreadable || data === null) {
      unreadableYears.push(year);
      continue;
    }
    if (data.scorer !== SCORER_VERSION) stale.push(year);
    const rows = data.tracks.filter((t) => t.confidence === 'weak' || t.confidence === 'missing');
    total += data.tracks.length;
    needsReview += rows.length;
    if (rows.length === 0) continue;
    console.log(`\n${year}: ${rows.length} of ${data.tracks.length} need a look`);
    for (const r of rows) {
      console.log(`  [${r.confidence}] ${r.source.name} - ${r.source.artist}`);
      const guess = r.candidate ?? (r.uri ? r : null);
      if (guess) console.log(`      best guess: ${guess.name} - ${guess.artist}  (${r.score})`);
      if (r.candidate) {
        // Both fields, because setting the uri alone leaves confidence at
        // 'weak': the publish guard still counts the row as unreviewed, and the
        // next matcher run overwrites the uri a person chose.
        console.log(`      promote with: "uri": "${r.candidate.uri}", "confidence": "promoted"`);
        console.log(
          `      accept: node scripts/spotify/match-tracks.mjs --promote ${year} ${r.index} ${r.candidate.uri}`
        );
        console.log(
          `      refuse: node scripts/spotify/match-tracks.mjs --reject ${year} ${r.index}`
        );
      }
    }
  }
  if (total === 0) {
    console.log('\nNOT MEASURED. No year carries a sidecar, so nothing has been scored yet.');
  } else {
    console.log(`\n${needsReview} of ${total} tracks need review.`);
  }
  if (unmatched.length > 0) {
    console.log(`${unmatched.length} year(s) never matched: ${unmatched.join(', ')}`);
  }
  if (unreadableYears.length > 0) {
    console.log(`${unreadableYears.length} year(s) unreadable: ${unreadableYears.join(', ')}`);
  }
  if (stale.length > 0) {
    // Their rows ARE in the ratio above, which is the point: a weak count from
    // an older rule is not a review of anything the current rule would publish.
    console.log(
      `${stale.length} year(s) above were scored by an older rule, so their counts are not a current review: ${stale.join(', ')}`
    );
  }
  // A ratio over a population this narrow is not a verdict on the catalogue, so
  // say what was left out rather than letting the reader infer it was nothing.
  if (unmatched.length > 0 || stale.length > 0 || unreadableYears.length > 0) {
    console.log('Those years are unreviewed. Match them before publishing anything public.');
  }
}

// The two human verdicts on a reviewed row. 'promoted' accepts the candidate,
// 'rejected' records that it is not the recording. Both are carried across a
// re-match and neither counts as an unreviewed weak row, so a reviewer can
// actually clear a year. Without the refusing half, a correctly reviewed
// non-match stayed `weak` and blocked its year forever.
const HUMAN_VERDICTS = ['promoted', 'rejected'];

// Resolve one reviewed row. The contract is that a promotion sets BOTH the uri
// and confidence: 'promoted', because the publish guard counts rows by
// confidence and the matcher only carries a row across a re-match when it reads
// a human verdict. Doing it here means a reviewer cannot perform half of it.
function promoteRow(year, index, uri) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  const { data, unreadable } = readSidecar(year);
  if (unreadable) {
    console.error(`${p}: unreadable, refusing to edit it`);
    process.exit(1);
  }
  if (data === null) {
    console.error(`${p}: no sidecar for ${year}; match it first`);
    process.exit(1);
  }
  if (/^spotify:track:[A-Za-z0-9]+$/.test(uri) === false) {
    console.error(`${uri}: not a spotify track uri`);
    process.exit(1);
  }
  const row = data.tracks.find((t) => t.index === Number(index));
  if (row === undefined) {
    console.error(`${year} has no row at index ${index}`);
    process.exit(1);
  }

  const was = row.confidence;
  row.uri = uri;
  row.confidence = 'promoted';
  if (row.candidate) {
    // Keep the names so the row still says what it points at.
    row.name = row.candidate.name;
    row.artist = row.candidate.artist;
    row.durationMs = row.candidate.durationMs;
  }
  data.matched = data.tracks.filter((t) => t.uri).length;
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);

  // Read it back, because the point of this subcommand is that the edit landed.
  const after = readSidecar(year).data.tracks.find((t) => t.index === Number(index));
  if (after.uri !== uri || after.confidence !== 'promoted') {
    console.error(`${p}: write did not take effect`);
    process.exit(1);
  }
  console.log(`${year}[${index}] ${was} -> promoted`);
  console.log(`  ${after.source.name} - ${after.source.artist}`);
  console.log(`  ${after.uri}`);
  console.log(`  ${year} now ${data.matched}/${data.tracks.length} matched`);
}

// Record that a candidate is NOT the recording. Keeps the candidate for the
// record, so the decision names a specific rejected recording, and drops the uri.
function rejectRow(year, index) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  const { data, unreadable } = readSidecar(year);
  if (unreadable) {
    console.error(`${p}: unreadable, refusing to edit it`);
    process.exit(1);
  }
  if (data === null) {
    console.error(`${p}: no sidecar for ${year}; match it first`);
    process.exit(1);
  }
  const row = data.tracks.find((t) => t.index === Number(index));
  if (row === undefined) {
    console.error(`${year} has no row at index ${index}`);
    process.exit(1);
  }

  const was = row.confidence;
  if (row.uri && !row.candidate) {
    row.candidate = {
      uri: row.uri,
      name: row.name,
      artist: row.artist,
      durationMs: row.durationMs,
    };
  }
  row.uri = null;
  row.confidence = 'rejected';
  data.matched = data.tracks.filter((t) => t.uri).length;
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);

  const after = readSidecar(year).data.tracks.find((t) => t.index === Number(index));
  if (after.confidence !== 'rejected' || after.uri !== null) {
    console.error(`${p}: write did not take effect`);
    process.exit(1);
  }
  console.log(`${year}[${index}] ${was} -> rejected`);
  console.log(`  ${after.source.name} - ${after.source.artist}`);
  console.log(
    `  refused: ${after.candidate?.name ?? '(nothing)'} - ${after.candidate?.artist ?? ''}`
  );
  console.log(`  ${year} now ${data.matched}/${data.tracks.length} matched`);
}

const args = process.argv.slice(2);
if (args.includes('--reject')) {
  const at = args.indexOf('--reject');
  const [year, index] = args.slice(at + 1, at + 3);
  if (!year || index === undefined) {
    console.error('usage: --reject <year> <index>');
    process.exit(1);
  }
  rejectRow(year, index);
} else if (args.includes('--promote')) {
  const at = args.indexOf('--promote');
  const [year, index, uri] = args.slice(at + 1, at + 4);
  if (!year || index === undefined || !uri) {
    console.error('usage: --promote <year> <index> <spotify:track:...>');
    process.exit(1);
  }
  promoteRow(year, index, uri);
} else if (args.includes('--report')) {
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
  // An unattended run has to say on exit whether anything was refused, because
  // nobody is reading the log as it happens.
  let failures = 0;
  for (const year of years) {
    const tracks = tracksForYear(year);
    if (tracks.length === 0) continue;

    // Resume instead of restarting, because a repeat run spends quota the first
    // run already paid for. A sidecar from an older scorer is not done.
    const { data: existing, unreadable } = readSidecar(year);
    if (unreadable && !force) {
      // Re-matching would overwrite promotions that cannot be read back, so this
      // refuses and makes the operator choose, having already named the file.
      console.error(
        `${year}: refusing to re-match over an unreadable sidecar; --force to discard it`
      );
      failures += 1;
      continue;
    }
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
      if (HUMAN_VERDICTS.includes(row.confidence)) promoted.set(row.index, row);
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
  if (failures > 0) {
    console.error(`\n${failures} year(s) were refused and not matched. See the lines above.`);
    process.exit(1);
  }
}
