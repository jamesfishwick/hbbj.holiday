import { metadataConfig } from './metadataConfig.js';

export const MAX_BADGES = 10;

// A keyword must stand as its own word, with an optional plural. A plain
// substring test found HOUSE in "jailhouse", LIVE in "alive" and SURF in
// "surfaced".
function wordPattern(keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![a-z0-9])${escaped}s?(?![a-z0-9])`, 'i');
}

function containsKeyword(text, keywords) {
  return keywords.some((keyword) => wordPattern(keyword).test(text));
}

function containsExclude(text, excludeKeywords) {
  if (!excludeKeywords) return false;
  return containsKeyword(text, excludeKeywords);
}

/**
 * Extract badge-worthy details from a mix's description, followed by the
 * genres derived from its tracklist. Capped at MAX_BADGES.
 */
export function extractMetadata(description, derivedGenres = []) {
  // Frontmatter such as a bare `genres:` parses to null, which a default
  // parameter does not catch, and a stray string would spread into characters.
  const derived = Array.isArray(derivedGenres) ? derivedGenres : [];
  // Derived genres come from the tracklist rather than the copy, so a year with
  // no description still has badges. Years whose liner notes are not written yet
  // have nothing for the keyword passes below to find.
  if (!description) return dedupe(derived).slice(0, MAX_BADGES);

  // Only the description is scanned. The liner notes name labels, influences
  // and other artists in passing, so any genre word anywhere in them became a
  // badge for the whole mix. The tracklist's genres cover what the notes held.
  const badges = [];
  const lowerDesc = description.toLowerCase();

  metadataConfig.rarity.forEach(({ keywords, badge }) => {
    if (containsKeyword(lowerDesc, keywords)) {
      badges.push(badge);
    }
  });

  // Extract pattern-based metadata from description
  Object.values(metadataConfig.patterns).forEach(({ regex, createBadge }) => {
    const match = description.match(regex);
    if (match) {
      const badge = createBadge(match);
      if (badge) badges.push(badge);
    }
  });

  const genres = [];
  metadataConfig.genres.forEach(({ keywords, exclude, badge }) => {
    if (containsKeyword(lowerDesc, keywords) && !containsExclude(lowerDesc, exclude)) {
      genres.push(badge);
    }
  });
  badges.push(...genres);

  metadataConfig.recording.forEach(({ keywords, exclude, badge }) => {
    if (containsKeyword(lowerDesc, keywords) && !containsExclude(lowerDesc, exclude)) {
      badges.push(badge);
    }
  });

  // Derived genres fill whatever the copy did not claim. Prose comes first
  // because somebody wrote it about this mix, where a derived badge only knows
  // what the artists are tagged with, so a year that gains liner notes shifts
  // its own words forward and drops the weakest derived ones off the end.
  badges.push(...derived);

  // The cap leaves room for the tracklist's genres after the copy's keywords.
  // At six, the liner notes alone filled every slot on every year, so the
  // genres derived from the artists never showed. Keep the first ones in
  // metadataConfig order, which is the authored priority. A seeded shuffle used
  // to pick them, but its seed was the description length, so editing one
  // character of copy replaced every badge on the card.
  return dedupe(badges).slice(0, MAX_BADGES);
}

function dedupe(list) {
  return [...new Set(list.filter(Boolean))];
}

/**
 * Truncate description to specified length
 * Adds ellipsis and preserves word boundaries
 */
export function truncateDescription(description, maxLength = 150) {
  if (!description || description.length <= maxLength) {
    return description;
  }

  const truncated = description.slice(0, maxLength);
  const lastSpace = truncated.lastIndexOf(' ');

  return lastSpace > 0 ? `${truncated.slice(0, lastSpace)}...` : `${truncated}...`;
}
