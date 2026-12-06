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

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIXES_DIR = 'content/mixes';
const TOKEN_CACHE = '.spotify-token.json';
const SCOPES = 'playlist-modify-public';

// Matches the scorer that wrote the sidecars. A year scored by an older rule is
// not safe to publish, because the rule changed what counts as a match.
const SCORER_VERSION = 2;

// Spotify takes at most this many uris per add request.
const ADD_BATCH = 100;

function fail(message) {
  console.error(message);
  process.exit(1);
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

  const state = Math.random().toString(36).slice(2);
  const authUrl = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: id,
    response_type: 'code',
    redirect_uri: redirect,
    scope: SCOPES,
    state,
  })}`;

  console.log('\nOpen this and approve the request:\n');
  console.log(`  ${authUrl}\n`);

  const port = Number(new URL(redirect).port || 8888);
  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirect);
      if (url.pathname !== new URL(redirect).pathname) {
        res.writeHead(404).end();
        return;
      }
      if (url.searchParams.get('state') !== state) {
        res.writeHead(400).end('state mismatch');
        server.close();
        reject(new Error('state mismatch'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Approved. Close this tab.');
      server.close();
      resolve(url.searchParams.get('code'));
    });
    server.listen(port);
    setTimeout(() => {
      server.close();
      reject(new Error('timed out waiting for the browser'));
    }, 180_000);
  });

  const token = await exchange({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirect,
  });
  fs.writeFileSync(TOKEN_CACHE, `${JSON.stringify(token, null, 2)}\n`, { mode: 0o600 });
  console.log(`cached a refresh token in ${TOKEN_CACHE}\n`);
  return token.access_token;
}

async function api(token, method, endpoint, body) {
  const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) fail(`${method} ${endpoint} failed: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

function sidecarFor(year) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function frontmatterPlaylistId(year) {
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  if (fs.existsSync(md) === false) return null;
  const m = /^spotifyPlaylistId:\s*"?([A-Za-z0-9]+)"?/m.exec(fs.readFileSync(md, 'utf8'));
  return m === null ? null : m[1];
}

function writePlaylistId(year, playlistId) {
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  let text = fs.readFileSync(md, 'utf8');
  if (/^spotifyPlaylistId:/m.test(text)) {
    text = text.replace(/^spotifyPlaylistId:.*$/m, `spotifyPlaylistId: "${playlistId}"`);
  } else {
    text = text.replace(/^(date: .*)$/m, `$1\nspotifyPlaylistId: "${playlistId}"`);
  }
  fs.writeFileSync(md, text);
}

// Everything that would make publishing a mistake, gathered before anything is
// created rather than discovered halfway through.
function blockers(year) {
  const found = [];
  const sidecar = sidecarFor(year);

  if (sidecar === null) {
    found.push('no spotify.json; run the matcher first');
    return { found, sidecar };
  }
  if (sidecar.scorer !== SCORER_VERSION) {
    found.push(`matched by scorer ${sidecar.scorer ?? 'unknown'}, current is ${SCORER_VERSION}`);
  }
  const unreviewed = sidecar.tracks.filter((t) => t.confidence === 'weak').length;
  if (unreviewed > 0) {
    found.push(`${unreviewed} weak match(es) not reviewed; see spotify:report`);
  }
  if (frontmatterPlaylistId(year) !== null) {
    found.push('already has a playlist id; --replace to overwrite its tracks');
  }
  if (sidecar.tracks.filter((t) => t.uri).length === 0) {
    found.push('no matched tracks');
  }
  return { found, sidecar };
}

async function publish(token, year, sidecar, replace) {
  const uris = sidecar.tracks.filter((t) => t.uri).map((t) => t.uri);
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
    await api(token, 'POST', `/playlists/${playlistId}/tracks`, {
      uris: uris.slice(0, ADD_BATCH),
    });
    console.log(`  created ${playlistId}`);
  }

  for (let i = ADD_BATCH; i < uris.length; i += ADD_BATCH) {
    await api(token, 'POST', `/playlists/${playlistId}/tracks`, {
      uris: uris.slice(i, i + ADD_BATCH),
    });
  }

  writePlaylistId(year, playlistId);

  // Read the playlist back rather than trusting the create response, because a
  // partial add would otherwise be published as complete.
  const back = await api(token, 'GET', `/playlists/${playlistId}?fields=id,name,tracks(total)`);
  console.log(`  read back: ${back.name}, ${back.tracks.total} tracks (sent ${uris.length})`);
  if (back.tracks.total !== uris.length) {
    fail(`  MISMATCH: sent ${uris.length} but the playlist holds ${back.tracks.total}`);
  }
  return playlistId;
}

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
  if (sidecar === null && all) continue;
  const matched = sidecar ? sidecar.tracks.filter((t) => t.uri).length : 0;
  const total = sidecar ? sidecar.tracks.length : 0;
  plan.push({ year, blockers: found, matched, total, sidecar });
}

console.log();
for (const row of plan) {
  const ready = row.blockers.length === 0 || (replace && row.blockers.length === 1);
  console.log(`${row.year}  ${row.matched}/${row.total} matched  ${ready ? 'READY' : 'BLOCKED'}`);
  for (const b of row.blockers) console.log(`    - ${b}`);
}

const ready = plan.filter((r) => r.blockers.length === 0 || (replace && r.blockers.length === 1));

if (!create) {
  console.log(`\n${ready.length} of ${plan.length} year(s) ready.`);
  console.log('This printed the plan and created nothing. Add --create to publish.');
  process.exit(0);
}

if (ready.length === 0) fail('\nNothing is ready to publish.');

console.log(`\nPublishing ${ready.length} year(s).`);
const token = await authorize();
for (const row of ready) {
  console.log(`${row.year}:`);
  await publish(token, row.year, row.sidecar, replace);
}
console.log('\nCommit the frontmatter changes to put the embeds on the site.');
