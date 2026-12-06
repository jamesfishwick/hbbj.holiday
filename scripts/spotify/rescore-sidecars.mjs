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
// find a better one the old rule passed over. So recall is a subset of a true
// re-match, and precision matches the current rule exactly. The rows it drops
// are rows the current rule rejects, which is the safe direction. Every file it
// writes records `candidatesFrom` so the provenance is in the data rather than
// in this comment, and the nightly matcher overwrites it with a real pass.

import fs from 'node:fs';
import path from 'node:path';
import { confidenceFor, scoreCandidate } from './lib/match.mjs';

const MIXES_DIR = 'content/mixes';
const SCORER_VERSION = 2;

const write = process.argv.includes('--write');
let keptTotal = 0;
let droppedTotal = 0;
const changed = [];

for (const year of fs.readdirSync(MIXES_DIR).sort()) {
  const p = path.join(MIXES_DIR, year, 'spotify.json');
  if (fs.existsSync(p) === false) continue;

  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (data.scorer === SCORER_VERSION) {
    console.log(`${year}: already at scorer ${SCORER_VERSION}, skipping`);
    continue;
  }

  let kept = 0;
  let dropped = 0;
  for (const row of data.tracks) {
    // A promotion is a person's decision and outranks any rule.
    if (row.confidence === 'promoted') {
      kept += 1;
      continue;
    }

    const recorded = row.candidate ?? (row.uri ? row : null);
    if (!recorded?.name) continue;

    const score = scoreCandidate(
      {
        name: recorded.name,
        artists: [{ name: recorded.artist }],
        duration_ms: recorded.durationMs,
      },
      row.source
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

if (!write) {
  console.log('This printed the plan and wrote nothing. Add --write to apply.');
  process.exit(0);
}

for (const { p, data } of changed) {
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
}

// Read every file back, because the point is that the site will now accept them.
let bad = 0;
for (const { year, p } of changed) {
  const back = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (back.scorer !== SCORER_VERSION) {
    console.error(`${year}: wrote scorer ${SCORER_VERSION} but reads back ${back.scorer}`);
    bad += 1;
  }
  if (back.tracks.some((t) => t.confidence === 'weak' && t.uri)) {
    console.error(`${year}: a weak row still carries a uri`);
    bad += 1;
  }
}
if (bad > 0) process.exit(1);
console.log(`\nwrote ${changed.length} sidecar(s), all reading back at scorer ${SCORER_VERSION}`);
