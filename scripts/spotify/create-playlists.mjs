// Create a public Spotify playlist for a year from its matched tracks, and
// write the new id back into the year's frontmatter so the site embeds it.
//
// This is the only script here that creates anything. A published playlist id
// cannot change once it is embedded and shared, so the default is to print the
// plan and do nothing; acting needs --create.
//
//   node --env-file=.env scripts/spotify/create-playlists.mjs 2006    # plan only
//   node --env-file=.env scripts/spotify/create-playlists.mjs 2006 --create
//   node --env-file=.env scripts/spotify/create-playlists.mjs --all   # plan only
//
// Needs playlist-modify-public, which the client credentials flow cannot grant,
// so the first run opens a browser once and caches a refresh token.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockersFor, isReady } from './lib/readiness.mjs';

const MIXES_DIR = 'content/mixes';
const TOKEN_CACHE = '.spotify-token.json';
// Create Playlist requires BOTH of these, per its reference page, even to make
// a public playlist. Requesting only playlist-modify-public gets a consent
// screen, a usable token, working reads, and then a bare 403 with an empty
// message on the create itself. Measured 2026-12-07 against two7s_clash, a
// premium account on an allowlisted development-mode app: GET /me and
// GET /me/playlists both answered 200 while POST /users/{id}/playlists answered
// 403, which reads as an account or app problem and is a missing scope.
const SCOPES = 'playlist-modify-public playlist-modify-private';

// Matches the scorer that wrote the sidecars. A year scored by an older rule is
// not safe to publish, because the rule changed what counts as a match.
const SCORER_VERSION = 2;

// Spotify takes at most this many uris per add request.
const ADD_BATCH = 100;

// How long the loopback callback waits for a person to approve. This was 180
// seconds, which assumed whoever runs the script is watching the terminal and
// clicks at once. In practice the url reaches someone who was doing something
// else, and a lapsed window costs a whole re-run, so the honest figure is
// minutes. Measured 2026-12-07: a first attempt lapsed at 180s unapproved.
const AUTH_WINDOW_MS = 15 * 60_000;

// For argument and setup errors, where there is nothing to clean up.
function fail(message) {
  console.error(message);
  process.exit(1);
}

// For a refusal inside publish(). It has to throw rather than exit, or it
// bypasses the handler that names the public playlist the run abandoned.
function refuse(message) {
  throw new Error(message);
}

function credentials() {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  // The loopback IP rather than localhost, which Spotify rejects.
  const redirect = process.env.SPOTIFY_REDIRECT_URI ?? 'http://127.0.0.1:8888/callback';
  if (!id || !secret) {
    fail('Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET. Run with --env-file=.env');
  }
  return { id, secret, redirect };
}

async function exchange(body) {
  const { id, secret } = credentials();
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body: new URLSearchParams(body),
  });
  if (!res.ok) fail(`token exchange failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// One browser round trip, then the refresh token is cached and reused.
async function authorize() {
  const { id, redirect } = credentials();

  if (fs.existsSync(TOKEN_CACHE)) {
    const cached = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'));
    const fresh = await exchange({
      grant_type: 'refresh_token',
      refresh_token: cached.refresh_token,
    });
    return fresh.access_token;
  }

  // A CSPRNG, not Math.random, which is xorshift128+ in V8. Without PKCE the
  // state was the only thing separating this run's authorization code from
  // anyone else's.
  const state = crypto.randomBytes(32).toString('base64url');
  // PKCE, so a code intercepted at the callback cannot be exchanged without the
  // verifier, which never leaves this process.
  const verifier = crypto.randomBytes(64).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const authUrl = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: id,
    response_type: 'code',
    redirect_uri: redirect,
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })}`;

  console.log('\nOpen this and approve the request:\n');
  console.log(`  ${authUrl}\n`);

  const port = Number(new URL(redirect).port || 8888);
  const code = await new Promise((resolve, reject) => {
    let timer = null;
    const done = (fn, arg) => {
      // The timer used to be left running, so a successful first-auth run hung
      // for up to three minutes after publishing.
      if (timer !== null) clearTimeout(timer);
      server.close();
      fn(arg);
    };
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirect);
      if (url.pathname !== new URL(redirect).pathname) {
        res.writeHead(404).end();
        return;
      }
      // A refusal at the consent screen came back as ?error=access_denied and
      // fell through to be reported as a token exchange failure.
      const denied = url.searchParams.get('error');
      if (denied !== null) {
        res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Declined. Close this tab.');
        done(reject, new Error(`authorization declined: ${denied}`));
        return;
      }
      if (url.searchParams.get('state') !== state) {
        res.writeHead(400).end('state mismatch');
        done(reject, new Error('state mismatch'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Approved. Close this tab.');
      done(resolve, url.searchParams.get('code'));
    });
    // Loopback only. With no host this bound ::, so during the 180-second window
    // the callback was reachable from the whole LAN.
    server.on('error', (err) => done(reject, err));
    server.listen(port, '127.0.0.1');
    timer = setTimeout(
      () =>
        done(
          reject,
          new Error(`no approval within ${Math.round(AUTH_WINDOW_MS / 60_000)} minutes`)
        ),
      AUTH_WINDOW_MS
    );
  });

  const token = await exchange({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirect,
    code_verifier: verifier,
  });
  fs.writeFileSync(TOKEN_CACHE, `${JSON.stringify(token, null, 2)}\n`, { mode: 0o600 });
  console.log(`cached a refresh token in ${TOKEN_CACHE}\n`);
  return token.access_token;
}

// Honours Retry-After on a 429 with a bounded retry count. match-tracks.mjs,
// which only reads, already did this; this is the script that creates state on
// someone's account, so a rate limit here abandons a public playlist whose id was
// never written down.
const MAX_429_RETRIES = 5;
const MAX_429_WAIT_MS = 60_000;

async function api(token, method, endpoint, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.status === 429 && attempt < MAX_429_RETRIES) {
      const wait = Math.min(Number(res.headers.get('Retry-After') || 2) * 1000, MAX_429_WAIT_MS);
      console.error(`  rate limited on ${method} ${endpoint}, waiting ${Math.round(wait / 1000)}s`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) {
      throw new Error(`${method} ${endpoint} failed: ${res.status} ${await res.text()}`);
    }
    return res.status === 204 ? null : res.json();
  }
}

// Returns { data } or { data: null, unreadable: true }, the shape
// match-tracks.mjs uses. Bare-parsing here meant one truncated file killed the
// whole --all plan before a single year printed, in the one tool that turns a
// one-way door.
function sidecarFor(year) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) return { data: null };
  try {
    return { data: JSON.parse(fs.readFileSync(p, 'utf8')) };
  } catch (err) {
    console.error(`  ${p}: unreadable (${err.message})`);
    return { data: null, unreadable: true };
  }
}

function frontmatterPlaylistId(year) {
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  if (fs.existsSync(md) === false) return null;
  const m = /^spotifyPlaylistId:\s*"?([A-Za-z0-9]+)"?/m.exec(fs.readFileSync(md, 'utf8'));
  return m === null ? null : m[1];
}

// Writes the id into the frontmatter and proves it landed. The insert branch was
// a bare replace whose no-match case returned the string unchanged and wrote
// identical bytes without throwing, which would have left a public playlist whose
// id is recorded nowhere and a second one created on the next run.
function writePlaylistId(year, playlistId) {
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  const before = fs.readFileSync(md, 'utf8');
  const existingId = frontmatterPlaylistId(year);

  // Anchored inside the leading --- block, so a body line beginning "date: "
  // cannot capture the insert.
  const fm = /^---\n[\s\S]*?\n---/.exec(before);
  if (fm === null) refuse(`  ${md}: no frontmatter block, refusing to write the id`);

  let block = fm[0];
  if (/^spotifyPlaylistId:/m.test(block)) {
    block = block.replace(/^spotifyPlaylistId:.*$/m, `spotifyPlaylistId: "${playlistId}"`);
  } else if (/^date: .*$/m.test(block)) {
    block = block.replace(/^(date: .*)$/m, `$1\nspotifyPlaylistId: "${playlistId}"`);
  } else {
    refuse(`  ${md}: frontmatter carries no date: line to anchor the insert`);
  }

  const text = before.slice(0, fm.index) + block + before.slice(fm.index + fm[0].length);
  if (text === before) {
    if (existingId === playlistId) {
      // --replace rewriting the same id into the same place. Nothing to write is
      // the correct outcome here, and failing exited 1 on every successful
      // replace, after the live playlist had already been overwritten.
      console.log(`  frontmatter already records ${playlistId}`);
    } else {
      refuse(`  ${md}: the insert matched nothing, so ${playlistId} was not recorded`);
    }
  } else {
    fs.writeFileSync(md, text);
  }

  // Read back either way, because the point is that the file names this id.
  const readBack = frontmatterPlaylistId(year);
  if (readBack !== playlistId) {
    refuse(`  ${md}: wrote ${playlistId} but reads back ${readBack ?? 'nothing'}`);
  }
}

// Reads the files and hands the pure decision in lib/readiness.mjs what it needs.
function blockers(year) {
  const { data: sidecar, unreadable } = sidecarFor(year);
  if (unreadable) {
    return {
      found: [{ kind: 'unreadable', why: 'spotify.json could not be parsed, see above' }],
      sidecar: null,
    };
  }
  const found = blockersFor({
    sidecar,
    playlistId: frontmatterPlaylistId(year),
    scorerVersion: SCORER_VERSION,
  });
  return { found, sidecar };
}

// How many tracks a playlist holds, or null when that cannot be determined.
// Never 0 for an unreadable playlist: a count and the absence of a count have
// to print differently, or an empty playlist and an unverifiable one look the
// same. Three shapes are tried, because this API does not serve the documented
// one: the tracks sub-resource 403s here, and the playlist object returns its
// items at the top level instead of a tracks paging object.
async function trackCount(token, playlistId) {
  try {
    const page = await api(token, 'GET', `/playlists/${playlistId}/tracks?limit=1`);
    if (Number.isInteger(page?.total)) return page.total;
  } catch {
    // Not permitted on this app. Fall through.
  }
  try {
    const full = await api(token, 'GET', `/playlists/${playlistId}`);
    if (Number.isInteger(full?.tracks?.total)) return full.tracks.total;
    if (Array.isArray(full?.items)) return full.items.length;
  } catch {
    // Fall through to the honest answer.
  }
  return null;
}

// Playlists the account already owns whose name matches what this script would
// create. Readiness is computed from frontmatter alone, which cannot see a
// playlist made in an earlier run or by hand, so a --create would have made a
// second one carrying the same name. Measured 2026-12-07: the account owns
// "Happy Birthday Baby Jesus 2010" while 2010's frontmatter held no id and the
// year planned READY.
async function existingByName(token) {
  const found = new Map();
  let endpoint = '/me/playlists?limit=50';
  while (endpoint) {
    const page = await api(token, 'GET', endpoint);
    for (const pl of page?.items ?? []) {
      const m = /^(?:happy birthday baby jesus|hbbj)\s+(\d{4})$/i.exec((pl.name ?? '').trim());
      if (m) found.set(m[1], { id: pl.id, name: pl.name });
    }
    endpoint = page?.next ? page.next.replace('https://api.spotify.com/v1', '') : null;
  }
  return found;
}

// Ids created during this process, so a failure can name what it abandoned.
const createdThisRun = [];

async function publish(token, year, sidecar, replace) {
  const uris = (Array.isArray(sidecar?.tracks) ? sidecar.tracks : [])
    .filter((t) => t.uri)
    .map((t) => t.uri);
  const existing = frontmatterPlaylistId(year);

  let playlistId = existing;
  if (replace && existing) {
    // PUT replaces the contents in place, which keeps the id that is already
    // embedded on the page and shared.
    await api(token, 'PUT', `/playlists/${existing}/tracks`, { uris: uris.slice(0, ADD_BATCH) });
    console.log(`  replaced the contents of ${existing}`);
  } else {
    const me = await api(token, 'GET', '/me');
    const created = await api(token, 'POST', `/users/${me.id}/playlists`, {
      name: `Happy Birthday Baby Jesus ${year}`,
      public: true,
      description: `The ${year} mix, as far as Spotify has it. hbbj.holiday/mix/${year}`,
    });
    playlistId = created.id;
    createdThisRun.push(playlistId);
    console.log(`  created ${playlistId}`);
    await api(token, 'POST', `/playlists/${playlistId}/tracks`, {
      uris: uris.slice(0, ADD_BATCH),
    });
  }

  for (let i = ADD_BATCH; i < uris.length; i += ADD_BATCH) {
    await api(token, 'POST', `/playlists/${playlistId}/tracks`, {
      uris: uris.slice(i, i + ADD_BATCH),
    });
  }

  // Read the playlist back before recording the id, not after. Writing first
  // meant the id was already in the markdown by the time the mismatch check
  // called fail(), so the next commit published the embed and the guard refused
  // nothing it was built to refuse.
  if (uris.length === 0) {
    // Checked before the read-back, because zero sent against an unreadable
    // count used to satisfy the comparison and certify an empty playlist.
    refuse(`  REFUSING: ${year} produced no uris, so there is nothing to publish`);
  }

  const total = await trackCount(token, playlistId);
  if (total === null) {
    // The count is unavailable rather than zero, and those must not share an
    // outcome. Measured 2026-12-07: `?fields=id,name,tracks(total)` comes back
    // as {id, name} with the projection silently dropped, so reading
    // back.tracks.total threw a TypeError on a playlist that had just been
    // created, and GET /playlists/{id}/tracks answers 403 on this app.
    refuse(
      `  UNVERIFIED: created ${playlistId} and sent ${uris.length} uris, but the track count could not be read, so the id was NOT recorded`
    );
  }
  console.log(`  read back: ${total} tracks (sent ${uris.length})`);
  if (total !== uris.length) {
    refuse(`  MISMATCH: sent ${uris.length} but the playlist holds ${total}`);
  }

  writePlaylistId(year, playlistId);
  return playlistId;
}

// Importing this module must not publish anything, so the CLI body only runs
// when the file is executed directly. Without this the work ran at import time
// and blockers(), where the readiness decision lives, could not be tested.
const isMain =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const create = args.includes('--create');
  const replace = args.includes('--replace');
  const all = args.includes('--all');
  const named = args.find((a) => a.startsWith('--') === false);

  if (!named && !all) {
    fail('Name a year, or --all. Add --create to actually publish.');
  }

  const years = named
    ? [named]
    : fs
        .readdirSync(MIXES_DIR)
        .filter((d) => d.startsWith('.') === false)
        .sort();

  const plan = [];
  for (const year of years) {
    const { found, sidecar } = blockers(year);
    // Under --all, skip a year that simply has no sidecar. An UNREADABLE one is
    // not that: it gets a row, because a stderr line scrolls past where a BLOCKED
    // row does not.
    if (sidecar === null && all && found.some((b) => b.kind === 'unreadable') === false) continue;
    // Guarded the same way lib/readiness.mjs guards it, since a sidecar with no
    // tracks array is a shape a test already pins as survivable there.
    const rows = Array.isArray(sidecar?.tracks) ? sidecar.tracks : [];
    const matched = rows.filter((t) => t.uri).length;
    const total = rows.length;
    plan.push({ year, blockers: found, matched, total, sidecar });
  }

  console.log();
  for (const row of plan) {
    console.log(
      `${row.year}  ${row.matched}/${row.total} matched  ${isReady(row.blockers, replace) ? 'READY' : 'BLOCKED'}`
    );
    for (const b of row.blockers) console.log(`    - ${b.why}`);
  }

  const ready = plan.filter((r) => isReady(r.blockers, replace));

  if (!create) {
    console.log(`\n${ready.length} of ${plan.length} year(s) ready.`);
    console.log('This printed the plan and created nothing. Add --create to publish.');
    process.exit(0);
  }

  if (ready.length === 0) fail('\nNothing is ready to publish.');

  console.log(`\nPublishing ${ready.length} year(s).`);

  let token;
  try {
    token = await authorize();
  } catch (err) {
    // Nothing has been created at this point, so there is nothing to orphan and
    // nothing to undo. Say what happened and how to retry, rather than letting a
    // declined consent or a lapsed window surface as an unhandled rejection.
    console.error(`\nAuthorization did not complete: ${err.message}`);
    console.error('Nothing was created. Re-run the same command to try again:');
    console.error(`  node --env-file=.env scripts/spotify/create-playlists.mjs ${args.join(' ')}`);
    process.exit(1);
  }
  // Nothing is created until the account has been checked for a playlist this
  // run would duplicate. An id already in frontmatter is a different case and
  // is handled by the has-id blocker.
  const already = await existingByName(token);
  const clashes = ready.filter(
    (r) => already.has(r.year) && frontmatterPlaylistId(r.year) === null
  );
  if (clashes.length > 0) {
    console.error(`\n${clashes.length} year(s) already have a playlist this run would duplicate:`);
    for (const r of clashes) {
      const hit = already.get(r.year);
      console.error(`  ${r.year}  "${hit.name}"  ${hit.id}`);
      console.error(
        `    adopt it:  spotifyPlaylistId: "${hit.id}"  in content/mixes/${r.year}/${r.year}.md`
      );
      console.error('    then re-run with --replace to refresh its contents');
    }
    console.error('\nNothing was created. Record or delete those first.');
    process.exit(1);
  }

  for (const row of ready) {
    console.log(`${row.year}:`);
    try {
      await publish(token, row.year, row.sidecar, replace);
    } catch (err) {
      // Anything that fails after the create leaves a public playlist nobody has
      // recorded, so say which one and how to remove it. Dying mid-loop used to
      // leave it nameless, and a re-run then created a duplicate.
      console.error(`\n${row.year}: ${err.message}`);
      // Only an id that reached no frontmatter is an orphan. Printing a DELETE
      // beside an id the site is already serving put an unpublish command for a
      // live playlist one paste away, with a sentence as the only guard.
      const recorded = new Set(
        fs
          .readdirSync(MIXES_DIR)
          .filter((d) => d.startsWith('.') === false)
          .map((d) => frontmatterPlaylistId(d))
          .filter(Boolean)
      );
      const orphans = createdThisRun.filter((id) => recorded.has(id) === false);
      const published = createdThisRun.filter((id) => recorded.has(id));
      if (orphans.length > 0) {
        console.error(`\n${orphans.length} playlist(s) were created and recorded nowhere:`);
        for (const id of orphans) {
          console.error(`  ${id}`);
          console.error(`    unpublish: DELETE /playlists/${id}/followers`);
          console.error(`    open     : https://open.spotify.com/playlist/${id}`);
        }
      }
      if (published.length > 0) {
        console.error(
          `\n${published.length} playlist(s) were created AND recorded, so leave them alone: ${published.join(', ')}`
        );
      }
      process.exit(1);
    }
  }
  console.log('\nCommit the frontmatter changes to put the embeds on the site.');
}
