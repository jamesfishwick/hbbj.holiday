// Re-judge every sidecar row against the current scoring rule, using the
// candidate each row already records. No network, no quota.
//
//   node scripts/spotify/rescore-sidecars.mjs          # plan only
//   node scripts/spotify/rescore-sidecars.mjs --write  # rewrite the sidecars
//
// Why this exists. The committed sidecars were scored before MIN_HALF_OVERLAP
// landed, so they carry no `scorer` and the site refuses them, which renders the
// coverage feature as never-measured on every page. A full re-match needs about
// 1,100 searches against a few hundred per rolling window, so it cannot happen
// before merge. Scoring is pure and each row stores its winning candidate's
// name, artist and duration, so the rule can be re-applied to the data already
// on disk.
//
// What this is NOT. It re-judges the candidate the old search found; it cannot
// find a better one the old rule passed over, so recall is a subset of a true
// re-match while the verdict on each row it keeps is the current rule's.
//
// Durations matter and are not in the sidecar. A row records only
// `source: {name, artist}`, while the matcher scores with the track's duration
// from the m3u8, and the duration term is worth +0.25 or -0.15. Scoring without
// it understates rows and can strip a uri the current rule would publish, so the
// durations are read back out of the tracklist by index here. The frontmatter
// years carry no timings and the matcher passes none for them either, so null is
// correct there rather than missing.
//
// Every file records `candidatesFrom` so the provenance is in the data. Note
// that stamping `scorer` makes match-tracks.mjs skip the year, so this has to
// reproduce the rule faithfully: there is no later pass that corrects it.

import fs from 'node:fs';
import path from 'node:path';
// The site's own splitter, so the per-index durations line up with the rows the
// matcher wrote. match-tracks.mjs cannot be imported for this: it has no main
// guard and does its work at import time.
import { splitTitle } from '../../utils/mixes.mjs';
import { confidenceFor, scoreCandidate } from './lib/match.mjs';

const MIXES_DIR = 'content/mixes';
const SCORER_VERSION = 2;

// Per-index durations for a year, or an empty array for a frontmatter year.
function durationsFor(year) {
  const m3u8 = path.join(MIXES_DIR, year, `${year}.m3u8`);
  if (fs.existsSync(m3u8) === false) return [];
  const out = [];
  for (const line of fs.readFileSync(m3u8, 'utf8').split(/\r\n|\r|\n/)) {
    const m = /^#EXTINF:([0-9.]+),(.*)$/.exec(line);
    if (m === null) continue;
    const [name] = splitTitle(m[2]);
    out.push({ name, duration: Math.round(Number(m[1])) });
  }
  return out;
}

const write = process.argv.includes('--write');
let keptTotal = 0;
let droppedTotal = 0;
let failures = 0;
const changed = [];

for (const year of fs.readdirSync(MIXES_DIR).sort()) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) continue;

  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (data.scorer === SCORER_VERSION) {
    console.log(`${year}: already at scorer ${SCORER_VERSION}, skipping`);
    continue;
  }

  const durations = durationsFor(year);
  if (durations.length > 0 && durations.length !== data.tracks.length) {
    console.error(
      `${year}: ${durations.length} tracklist entries against ${data.tracks.length} rows, refusing to rescore`
    );
    failures += 1;
    continue;
  }

  let kept = 0;
  let dropped = 0;
  for (const [index, row] of data.tracks.entries()) {
    // A promotion is a person's decision and outranks any rule.
    // A human verdict in either direction outranks any rule and is left alone.
    if (row.confidence === 'promoted' || row.confidence === 'rejected') {
      if (row.uri) kept += 1;
      continue;
    }

    const recorded = row.candidate ?? (row.uri ? row : null);
    if (!recorded?.name) {
      // No candidate and no uri, so there is nothing to re-judge. State the
      // verdict rather than leaving the old rule's score under a new stamp.
      // All 37 such rows today are already `missing`, which makes that an
      // accident of the matcher rather than something enforced here.
      row.uri = null;
      row.score = 0;
      row.confidence = 'missing';
      continue;
    }

    // The matcher scores against the track INCLUDING its duration, so the
    // source has to be reassembled with it or the duration term never applies.
    const entry = durations[index];
    if (entry !== undefined && entry.name !== row.source.name) {
      console.error(
        `${year}[${index}]: tracklist says "${entry.name}", row says "${row.source.name}"`
      );
      failures += 1;
      break;
    }
    const score = scoreCandidate(
      {
        name: recorded.name,
        artists: [{ name: recorded.artist }],
        duration_ms: recorded.durationMs,
      },
      { ...row.source, duration: entry?.duration ?? null }
    );
    const confidence = confidenceFor(score);
    const publishable = confidence === 'exact' || confidence === 'likely';

    row.score = Number(score.toFixed(3));
    row.confidence = confidence;
    if (publishable) {
      row.uri = recorded.uri ?? row.uri;
      row.name = recorded.name;
      row.artist = recorded.artist;
      row.durationMs = recorded.durationMs;
      delete row.candidate;
      kept += 1;
    } else {
      // A row the current rule will not publish keeps its candidate for review
      // and surrenders its uri, which is what makes coverage honest.
      if (row.uri) dropped += 1;
      row.candidate = {
        uri: recorded.uri ?? row.uri,
        name: recorded.name,
        artist: recorded.artist,
        durationMs: recorded.durationMs,
      };
      row.uri = null;
    }
  }

  data.scorer = SCORER_VERSION;
  data.matched = data.tracks.filter((t) => t.uri).length;
  data.total = data.tracks.length;
  // Provenance, so nothing here claims to be a fresh search pass.
  data.candidatesFrom = 'offline rescore of the pre-MIN_HALF_OVERLAP search pass';

  console.log(`${year}: ${data.matched}/${data.total} matched  (kept ${kept}, dropped ${dropped})`);
  keptTotal += kept;
  droppedTotal += dropped;
  changed.push({ year, p, data });
}

console.log(`\nkept ${keptTotal}, dropped ${droppedTotal}, across ${changed.length} year(s)`);

if (failures > 0) {
  console.error(`\n${failures} year(s) refused. Nothing was written.`);
  process.exit(1);
}

if (!write) {
  console.log('This printed the plan and wrote nothing. Add --write to apply.');
  process.exit(0);
}

// Check the in-memory documents BEFORE anything reaches disk. Writing first and
// verifying after leaves bad data on disk already stamped, and the stamp is what
// makes the matcher skip the year, so a failed write would become permanent.
let bad = 0;
for (const { year, data } of changed) {
  if (data.scorer !== SCORER_VERSION) {
    console.error(`${year}: document does not carry scorer ${SCORER_VERSION}`);
    bad += 1;
  }
  if (data.tracks.some((t) => t.confidence === 'weak' && t.uri)) {
    console.error(`${year}: a weak row still carries a uri`);
    bad += 1;
  }
  if (data.matched !== data.tracks.filter((t) => t.uri).length) {
    console.error(`${year}: matched count disagrees with the rows`);
    bad += 1;
  }
}
if (bad > 0) {
  console.error('\nRefusing to write. No file was touched.');
  process.exit(1);
}

for (const { p, data } of changed) {
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
}

// And read each one back off disk, because the site reads the file.
for (const { year, p } of changed) {
  const back = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (back.scorer !== SCORER_VERSION) {
    console.error(`${year}: wrote scorer ${SCORER_VERSION} but reads back ${back.scorer}`);
    process.exit(1);
  }
}
console.log(`\nwrote ${changed.length} sidecar(s), all reading back at scorer ${SCORER_VERSION}`);
