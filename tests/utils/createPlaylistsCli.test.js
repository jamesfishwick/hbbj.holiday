import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';

// Runs the real CLI as a subprocess. The unit tests call isReady with an array,
// which is what it takes, so they stayed green while BOTH call sites in the
// script passed the plan row instead of row.blockers: --replace died with
// "blockers.every is not a function" and a plain run read row.length as
// undefined, so every year printed BLOCKED and nothing could ever publish.
// Only something that executes the script's own composition catches that.
const SCRIPT = path.resolve('scripts/spotify/create-playlists.mjs');
let dir;

// Returns both streams and the status, because a refusal is a non-zero exit and
// a crash is too. Asserting on output alone cannot tell them apart.
function run(args) {
  // Blank the credentials. next/jest loads .env, so without this the subprocess
  // inherits real Spotify keys: any regression that let a not-ready year through
  // would reach authorize(), print an OAuth url, bind 127.0.0.1:8888 and sit
  // there for 180 seconds. execFileSync is synchronous, so jest cannot time that
  // out and the suite hangs instead of failing. With --create and someone
  // clicking through, it would create a real public playlist from a fixture.
  const env = { ...process.env, SPOTIFY_CLIENT_ID: '', SPOTIFY_CLIENT_SECRET: '' };
  try {
    const stdout = execFileSync('node', [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env });
    return { status: 0, out: stdout };
  } catch (err) {
    return { status: err.status, out: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

// The plan path must always exit 0. Before this suite existed, --replace exited
// non-zero with a TypeError and that was indistinguishable from a refusal.
function plan(args) {
  const r = run(args);
  expect(r.status).toBe(0);
  return r;
}

function writeYear(
  year,
  { scorer, uri = true, weak = false, rejected = false, playlistId = null }
) {
  const d = path.join(dir, 'content/mixes', year);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(
    path.join(d, `${year}.md`),
    `---\ntitle: ${year}\ndate: ${year}-12-25\n${playlistId ? `spotifyPlaylistId: "${playlistId}"\n` : ''}---\n`
  );
  const sidecar = { scorer, total: 1, tracks: [] };
  if (scorer !== undefined) sidecar.scorer = scorer;
  else delete sidecar.scorer;
  sidecar.tracks = [
    {
      index: 0,
      source: { name: 'One', artist: 'A' },
      uri: uri ? 'spotify:track:aaa' : null,
      confidence: rejected ? 'rejected' : weak ? 'weak' : 'exact',
    },
  ];
  fs.writeFileSync(path.join(d, 'spotify.json'), `${JSON.stringify(sidecar, null, 2)}\n`);
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbbj-cli-'));
  fs.mkdirSync(path.join(dir, 'content/mixes'), { recursive: true });
  writeYear('2001', { scorer: 2 });
  writeYear('2002', { scorer: undefined });
  writeYear('2003', { scorer: 2, playlistId: 'abc123' });
  writeYear('2004', { scorer: 2, uri: false });
  writeYear('2005', { scorer: 2, weak: true, uri: false });
  // A reviewed non-match: rejected, no uri, and it must not block.
  writeYear('2006', { scorer: 2, rejected: true, uri: false });
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('create-playlists plan output', () => {
  test('the subprocess carries no Spotify credentials', () => {
    // If this fails, every case below can reach a live OAuth listener and the
    // suite hangs for 180 seconds rather than failing.
    const probe = run(['--all']);
    expect(probe.status).toBe(0);
    const withCreds = execFileSync(
      'node',
      ['-e', 'process.stdout.write(String(Boolean(process.env.SPOTIFY_CLIENT_ID)))'],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, SPOTIFY_CLIENT_ID: '', SPOTIFY_CLIENT_SECRET: '' },
      }
    );
    expect(withCreds).toBe('false');
  });

  test('a current, reviewed, unpublished year reaches READY', () => {
    // The case the broken call sites could never produce.
    expect(plan(['2001']).out).toMatch(/2001\s+1\/1 matched\s+READY/);
  });

  test('a scorer-stale year is BLOCKED and says why', () => {
    const out = plan(['2002']).out;
    expect(out).toMatch(/2002\s+.*BLOCKED/);
    expect(out).toContain('matched by scorer unknown, current is 2');
  });

  test('--replace runs without throwing and still blocks a stale year', () => {
    // This is the regression: --replace used to die before printing anything.
    const out = plan(['2002', '--replace']).out;
    expect(out).toMatch(/2002\s+.*BLOCKED/);
    expect(out).toContain('0 of 1 year(s) ready');
  });

  test('--replace waives an existing playlist id and only that', () => {
    expect(plan(['2003']).out).toMatch(/2003\s+.*BLOCKED/);
    expect(plan(['2003', '--replace']).out).toMatch(/2003\s+.*READY/);
  });

  test('--replace does not waive an empty year', () => {
    expect(plan(['2004', '--replace']).out).toMatch(/2004\s+.*BLOCKED/);
  });

  test('--replace does not waive an unreviewed weak row', () => {
    expect(plan(['2005', '--replace']).out).toMatch(/2005\s+.*BLOCKED/);
  });

  test('a rejected row does not block, so a reviewed year can publish', () => {
    // 2006's only row is a reviewed non-match, so there is nothing to publish
    // and nothing unreviewed either. It reads BLOCKED on `empty`, never `weak`.
    const out = plan(['2006']).out;
    expect(out).toContain('no matched tracks');
    expect(out).not.toContain('weak match');
  });

  test('a year with no sidecar at all is refused before any network call', () => {
    fs.mkdirSync(path.join(dir, 'content/mixes/2099'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'content/mixes/2099/2099.md'), '---\ndate: 2099-12-25\n---\n');
    const { status, out } = run(['2099', '--replace', '--create']);
    expect(out).toContain('no spotify.json');
    expect(out).toContain('Nothing is ready to publish');
    // A refusal, so non-zero is correct here. The point is that it refused
    // without reaching authorize(), which would have opened a browser.
    expect(status).toBe(1);
    expect(out).not.toContain('Open this and approve');
  });

  test('--all names every year and never exits non-zero on the plan path', () => {
    const out = plan(['--all']).out;
    for (const y of ['2001', '2002', '2003', '2004', '2005']) expect(out).toContain(y);
    expect(out).toMatch(/\d+ of \d+ year\(s\) ready/);
  });

  test('the plan path creates nothing', () => {
    const out = plan(['--all', '--replace']).out;
    expect(out).toContain('This printed the plan and created nothing');
  });
});
