// Pure scoring for Spotify track matching. Separated from the script so the
// part most likely to regress can be tested without a network call.

// A duration within this many seconds of the m3u8 value is treated as the same
// recording. It is the single best discriminator for this catalogue, where a
// title like "Silent Night" returns hundreds of unrelated results.
const DURATION_TOLERANCE_S = 5;

// Titles carry provenance the catalogue does not: YouTube ids from the 2023
// rips, remaster years, and "(Official Lyric Video)".
export function cleanTitle(raw) {
  return String(raw)
    .replace(/\[[A-Za-z0-9_-]{11}\]/g, '')
    .replace(/\((?:official\s+)?(?:lyric\s+)?(?:music\s+)?video\)/gi, '')
    .replace(/-\s*\d{4}\s+(?:digital\s+)?remaster(?:ed)?/gi, '')
    .replace(/\(\d{4}\s+remaster(?:ed)?\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function norm(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// How much of the shorter name appears in the longer one. Spotify credits every
// performer, so "The Cocteau Twins" meets "Cocteau Twins, Robin Guthrie,
// Elizabeth Fraser, Simon Raymonde" for the same recording, and dividing by the
// longer set would score that correct match at 0.25.
export function tokenContainment(a, b) {
  const x = new Set(norm(a).split(' ').filter(Boolean));
  const y = new Set(norm(b).split(' ').filter(Boolean));
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const token of x) if (y.has(token)) shared++;
  return shared / Math.min(x.size, y.size);
}

export function tokenOverlap(a, b) {
  const x = new Set(norm(a).split(' ').filter(Boolean));
  const y = new Set(norm(b).split(' ').filter(Boolean));
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / Math.max(x.size, y.size);
}

// Both halves of a candidate have to agree before its score counts. Averaging
// them alone let one perfect half carry a candidate whose other half matched
// nothing, which is how a shared title reaches `likely` on a different artist's
// recording: a perfect title scores 1, a wholly unrelated artist scores 0, the
// average is 0.5, and the duration bonus further down lifts that to 0.75.
//
// Measured 2026-12-06 by scoring each case with the floor and with it removed,
// which is the only comparison that isolates this rule. Califone's "Welcome
// Christmas" against a Walk off the Earth song of the same name goes 0.750
// (likely) to 0.000 (missing), and Mark Kozelek's "White Christmas" against his
// own "O Christmas Tree" goes 0.917 (exact) to 0.000. Without the floor the
// second would have been published with a uri and no review at all.
//
// Comparing committed sidecars across revisions does NOT measure this and will
// say the rule changed nothing, because those rows were written by the
// pre-floor scorer and carry its scores until the matcher runs again.
//
// The value is the point below which a half is treated as not agreeing at all.
// 0.34 admits a two-of-three token match (0.667) and a one-of-two (0.5) while
// refusing one-of-three (0.333), which is the smallest overlap a correct match
// in this catalogue has been observed to produce.
const MIN_HALF_OVERLAP = 0.34;

// The ceiling for a candidate matched on title alone, set just under the
// `likely` boundary in confidenceFor so such a row is always reviewed. Measured
// 2026-12-06: exactly one of the 380 tracklist entries carries no artist, and it
// was promoted by hand anyway, so this costs nothing and closes the path that
// could publish an unreviewed guess.
const MAX_TITLE_ONLY_SCORE = 0.59;

export function scoreCandidate(candidate, track) {
  const artists = candidate.artists.map((a) => a.name).join(' ');

  // A few tracklists carry the artist and the title the other way about, so
  // both readings are scored and the better one wins.
  // The title is compared symmetrically, because an extra word there usually
  // means a different song. The artist is compared by containment, because an
  // extra name there usually means the same record with fuller credits.
  const pairs = [
    [tokenOverlap(candidate.name, track.name), tokenContainment(artists, track.artist)],
    [tokenOverlap(candidate.name, track.artist), tokenContainment(artists, track.name)],
  ];

  // One tracklist entry has no artist at all, so there is no artist half to
  // agree and the title has to carry it alone.
  const haveArtist = String(track.artist ?? '').trim() !== '';

  let score = 0;
  for (const [titleOverlap, artistOverlap] of pairs) {
    // The floor applies to the title-only path too. Skipping it there let a
    // one-of-three token title be recorded as a reviewable near miss.
    const half = haveArtist ? Math.min(titleOverlap, artistOverlap) : titleOverlap;
    if (half < MIN_HALF_OVERLAP) continue;
    const combined = haveArtist ? (titleOverlap + artistOverlap) / 2 : titleOverlap;
    if (combined > score) score = combined;
  }
  if (score === 0) return 0;

  if (Number.isFinite(track.duration) && track.duration > 0) {
    const delta = Math.abs(candidate.duration_ms / 1000 - track.duration);
    // A duration agreement is the strongest single signal here, so it is worth
    // a quarter of the scale: it promotes a half-agreeing candidate (0.5) to
    // `likely` but cannot by itself reach `exact`.
    if (delta <= DURATION_TOLERANCE_S) score += 0.25;
    // Half a minute out is a different arrangement, an edit or a live take
    // rather than a tagging difference, so it costs enough to drop a `likely`
    // to `weak` without forcing it all the way to `missing`.
    else if (delta > 30) score -= 0.15;
  }

  // With no artist there is nothing corroborating the title, so this path never
  // publishes on its own: the score is held below the `likely` boundary and a
  // person promotes the row or it stays uncovered. This has to come after the
  // duration bonus, since that bonus alone lifts any admitted title over the
  // line, which is the whole reason a floor cannot do this job.
  if (!haveArtist) return Math.min(score, MAX_TITLE_ONLY_SCORE);
  return score;
}

// The bands are set by what each score can be made of. 0.85 needs both halves
// near-perfect, so it is safe to publish unreviewed. 0.6 is reachable by a
// strong pair or by a half-agreement plus the duration bonus, so it publishes
// but is worth reading. 0.35 is the lowest score a real match has produced here,
// so below it there is nothing to review and above it a person decides.
export function confidenceFor(score) {
  if (score >= 0.85) return 'exact';
  if (score >= 0.6) return 'likely';
  if (score >= 0.35) return 'weak';
  return 'missing';
}
