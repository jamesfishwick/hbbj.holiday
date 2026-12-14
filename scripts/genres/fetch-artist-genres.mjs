// Build the genre badges for each year from its own artists.
//
//   node scripts/genres/fetch-artist-genres.mjs            # plan only
//   node scripts/genres/fetch-artist-genres.mjs --write    # write frontmatter
//   node scripts/genres/fetch-artist-genres.mjs --refetch  # ignore the cache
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

const MIXES_DIR = 'content/mixes';
const CACHE_PATH = 'content/artist-genres.json';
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

// MusicBrainz tags are free text, so the lexicon maps what artists are actually
// tagged with onto the badge vocabulary the site already uses. Order matters:
// the first entry whose pattern matches a tag wins, which puts the compounds
// ahead of the words they contain.
const LEXICON = [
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

export function badgesForTags(tags) {
  const out = [];
  for (const [pattern, badge] of LEXICON) {
    if (out.includes(badge)) continue;
    if (tags.some((t) => pattern.test(t.toLowerCase()))) out.push(badge);
  }
  return out;
}

// A badge earns its place by describing more than one record, which keeps a
// single oddly tagged artist from labelling a whole year.
function badgesForYear(artistNames, cache, minArtists = 2) {
  const counts = new Map();
  let covered = 0;
  for (const name of artistNames) {
    const entry = cache.artists[name];
    if (!entry?.looked) continue;
    const badges = badgesForTags(entry.tags);
    if (badges.length) covered += 1;
    for (const b of badges) counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  const ranked = [...counts.entries()]
    .filter(([, n]) => n >= minArtists)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { badges: ranked.slice(0, 6).map(([b]) => b), ranked, covered };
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
    const names = [];
    if (fs.existsSync(m3u8)) {
      for (const line of fs.readFileSync(m3u8, 'utf8').split(/\r\n|\r|\n/)) {
        if (!line.startsWith('#EXTINF:')) continue;
        const title = line.slice(line.indexOf(',') + 1);
        const cut = title.lastIndexOf(' - ');
        if (cut > 0) names.push(title.slice(cut + 3).trim());
      }
    }
    // A Spotify-only year keeps its artists in the frontmatter tracklist, where
    // the list marker sits on the name line and artist is the line under it.
    if (!names.length) {
      const fm = fs.readFileSync(md, 'utf8');
      for (const m of fm.matchAll(/^\s+artist:\s*["']?(.+?)["']?\s*$/gm)) names.push(m[1].trim());
    }
    out.set(year, names.filter(Boolean));
  }
  return out;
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
  const cache = readCache();
  if (cache.mapperVersion !== MAPPER_VERSION) {
    console.log(
      `cache was written under lexicon ${cache.mapperVersion}, this run maps under ${MAPPER_VERSION}, so badges may move`
    );
  }

  const years = yearsWithArtists();
  const wanted = [...new Set([...years.values()].flat())];
  const missing = refetch ? wanted : wanted.filter((n) => !cache.artists[n]?.looked);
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

  console.log('\nyear  artists  tagged  badges');
  const plan = [];
  for (const [year, names] of years) {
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

const isMain = process.argv[1] !== undefined && process.argv[1].endsWith('fetch-artist-genres.mjs');
if (isMain) await main();
