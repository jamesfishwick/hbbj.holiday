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

export function tokenOverlap(a, b) {
  const x = new Set(norm(a).split(' ').filter(Boolean));
  const y = new Set(norm(b).split(' ').filter(Boolean));
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / Math.max(x.size, y.size);
}

// Score a candidate against the track both ways round, because a handful of
// m3u8 entries carry the artist and title the other way about.
export function scoreCandidate(candidate, track) {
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

export function confidenceFor(score) {
  if (score >= 0.85) return 'exact';
  if (score >= 0.6) return 'likely';
  if (score >= 0.35) return 'weak';
  return 'missing';
}
