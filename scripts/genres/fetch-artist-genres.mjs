// Build the genre badges for each year from its own artists.
//
//   node scripts/genres/fetch-artist-genres.mjs            # plan only
//   node scripts/genres/fetch-artist-genres.mjs --write    # write frontmatter
//   node scripts/genres/fetch-artist-genres.mjs --refetch  # ignore the cache
//   node scripts/genres/fetch-artist-genres.mjs --cached-only  # no lookups
//
// Eleven of the eighteen years carry no badges, because extractMetadata reads
// the description and the body, and only the recent years have liner notes long
// enough to scrape. The tracklist is the one thing every year has, so the
// genres come from the artists on it.
//
// Spotify is not the source: its artist object no longer carries a `genres`
// field at all on this tier, verified against Prince, Bob Dylan and OutKast,
// who returned only external_urls, href, id, images, name, type and uri.
// MusicBrainz publishes genre tags, needs no key, and asks for a contactable
// User-Agent, which the public site URL satisfies without sending anyone's
// address to a third party.
//
// Results are cached and committed, so a re-run costs nothing and the build
// calls no API.

import fs from 'node:fs';
import path from 'node:path';

import { badgesForTracks, tracksFromFrontmatter, tracksFromM3u8 } from './lib/discogs.mjs';
import { artistsFromFrontmatter, artistsFromM3u8, badgesForYear } from './lib/genres.mjs';

const MIXES_DIR = 'content/mixes';
const CACHE_PATH = 'content/artist-genres.json';
// Filled by fetch-discogs-genres.mjs. Without it the badges come from
// MusicBrainz alone, as they did before Discogs was added.
const DISCOGS_CACHE_PATH = 'content/discogs-genres.json';
const USER_AGENT = 'hbbj.holiday/1.0 ( https://hbbj.holiday )';

// MusicBrainz asks for one request a second and throttles bursts harder than
// that average suggests: a 1.5s spacing still drew 503s on roughly a quarter of
// a 266-artist run. Every one of those failures was a 503 rather than a miss,
// and failures stay uncached, so a re-run picks them up without refetching what
// already worked.
const REQUEST_SPACING_MS = 2000;
const MAX_RETRIES = 4;
const RETRY_BACKOFF_MS = 5000;

// The cache holds raw tags, so badges are recomputed on every run and a lexicon
// change reaches years already written without refetching anything. This number
// records which lexicon last wrote the frontmatter, so a diff that moves badges
// can be told apart from one that only moved tags.
const MAPPER_VERSION = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readCache() {
  if (!fs.existsSync(CACHE_PATH)) return { mapperVersion: MAPPER_VERSION, artists: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    return { mapperVersion: raw.mapperVersion ?? 0, artists: raw.artists ?? {} };
  } catch (err) {
    console.error(`${CACHE_PATH}: unreadable, starting fresh`, err.message);
    return { mapperVersion: MAPPER_VERSION, artists: {} };
  }
}

// A cached artist carries its tags and whether the lookup happened at all, so
// "asked and MusicBrainz knows nothing" stays distinguishable from "never
// asked". Collapsing those two into an empty array would make every re-run
// retry the artists that genuinely have no tags.
async function lookupArtist(name) {
  const url = `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(name)}&limit=1&fmt=json`;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) {
      const match = (await res.json()).artists?.[0];
      return {
        looked: true,
        matched: match?.name ?? null,
        tags: (match?.tags ?? [])
          .slice()
          .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
          .map((t) => t.name),
      };
    }
    if (res.status === 503 && attempt < MAX_RETRIES) {
      await sleep(RETRY_BACKOFF_MS * attempt);
      continue;
    }
    return { looked: false, error: `HTTP ${res.status}`, matched: null, tags: [] };
  }
  return { looked: false, error: 'retries exhausted', matched: null, tags: [] };
}

function yearsWithArtists() {
  const years = fs
    .readdirSync(MIXES_DIR)
    .filter((d) => /^\d{4}$/.test(d))
    .sort();
  const out = new Map();
  for (const year of years) {
    const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
    const md = path.join(MIXES_DIR, year, `${year}.md`);
    if (!fs.existsSync(md)) continue;
    let names = fs.existsSync(m3u8) ? artistsFromM3u8(fs.readFileSync(m3u8, 'utf8')) : [];
    if (!names.length) names = artistsFromFrontmatter(fs.readFileSync(md, 'utf8'));
    out.set(year, names.filter(Boolean));
  }
  return out;
}

function tracksForYear(year) {
  const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
  const md = path.join(MIXES_DIR, year, `${year}.md`);
  const tracks = fs.existsSync(m3u8) ? tracksFromM3u8(fs.readFileSync(m3u8, 'utf8')) : [];
  return tracks.length ? tracks : tracksFromFrontmatter(fs.readFileSync(md, 'utf8'));
}

function readDiscogsCache() {
  if (!fs.existsSync(DISCOGS_CACHE_PATH)) return null;
  return JSON.parse(fs.readFileSync(DISCOGS_CACHE_PATH, 'utf8'));
}

function writeFrontmatter(year, badges) {
  const p = path.join(MIXES_DIR, year, `${year}.md`);
  const src = fs.readFileSync(p, 'utf8');
  const end = src.indexOf('\n---', 4);
  if (!src.startsWith('---') || end === -1) throw new Error(`${p}: no frontmatter block`);
  const head = src.slice(0, end);
  const rest = src.slice(end);
  const line = `genres: [${badges.map((b) => JSON.stringify(b)).join(', ')}]`;
  const next = /^genres:.*$/m.test(head) ? head.replace(/^genres:.*$/m, line) : `${head}\n${line}`;
  fs.writeFileSync(p, next + rest);
}

async function main() {
  const write = process.argv.includes('--write');
  const refetch = process.argv.includes('--refetch');
  // Plans and writes from the caches alone, so badges can be rebuilt while
  // MusicBrainz is unreachable. Uncached artists simply contribute nothing.
  const cachedOnly = process.argv.includes('--cached-only');
  const cache = readCache();
  if (cache.mapperVersion !== MAPPER_VERSION) {
    console.log(
      `cache was written under lexicon ${cache.mapperVersion}, this run maps under ${MAPPER_VERSION}, so badges may move`
    );
  }

  const years = yearsWithArtists();
  const wanted = [...new Set([...years.values()].flat())];
  const uncached = wanted.filter((n) => !cache.artists[n]?.looked);
  const missing = cachedOnly ? [] : refetch ? wanted : uncached;
  if (cachedOnly && uncached.length) console.log(`${uncached.length} artist(s) uncached, skipped`);
  console.log(`${years.size} years, ${wanted.length} unique artists, ${missing.length} to look up`);

  let failures = 0;
  for (const [i, name] of missing.entries()) {
    const entry = await lookupArtist(name);
    cache.artists[name] = entry;
    if (!entry.looked) failures += 1;
    if (i % 20 === 0 || i === missing.length - 1) {
      process.stdout.write(`  ${i + 1}/${missing.length} looked up\n`);
    }
    fs.writeFileSync(
      CACHE_PATH,
      `${JSON.stringify({ mapperVersion: MAPPER_VERSION, artists: cache.artists }, null, 2)}\n`
    );
    if (i < missing.length - 1) await sleep(REQUEST_SPACING_MS);
  }
  if (failures) console.log(`  ${failures} lookup(s) did not complete and stay uncached`);

  const discogs = readDiscogsCache();
  console.log(
    discogs ? '\nyear  tracks  tagged  mb  discogs  badges' : '\nyear  artists  tagged  badges'
  );
  const plan = [];
  for (const [year, names] of years) {
    if (discogs) {
      const tracks = tracksForYear(year);
      const { badges, covered, sources } = badgesForTracks(tracks, cache, discogs);
      plan.push({ year, badges });
      console.log(
        `${year}  ${String(tracks.length).padStart(6)}  ${String(covered).padStart(6)}  ${String(sources.musicbrainz).padStart(2)}  ${String(sources.discogs).padStart(7)}  ${badges.join(' ') || '(none)'}`
      );
      continue;
    }
    const { badges, covered } = badgesForYear(names, cache);
    plan.push({ year, badges });
    console.log(
      `${year}  ${String(names.length).padStart(7)}  ${String(covered).padStart(6)}  ${badges.join(' ') || '(none)'}`
    );
  }

  if (!write) {
    console.log('\nThis printed the plan and wrote nothing. Add --write to apply.');
    return;
  }
  let written = 0;
  for (const { year, badges } of plan) {
    if (!badges.length) continue;
    writeFrontmatter(year, badges);
    written += 1;
  }
  console.log(`\nwrote genres into ${written} year(s)`);
}

const isMain = process.argv[1]?.endsWith('fetch-artist-genres.mjs');
if (isMain) await main();
