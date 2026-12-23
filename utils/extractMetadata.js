import { metadataConfig } from './metadataConfig.js';

export const MAX_BADGES = 10;

/**
 * Check if text contains any of the keywords
 */
function containsKeyword(text, keywords) {
  return keywords.some((keyword) => text.includes(keyword));
}

/**
 * Check if text contains any of the exclude keywords
 */
function containsExclude(text, excludeKeywords) {
  if (!excludeKeywords) return false;
  return excludeKeywords.some((keyword) => text.includes(keyword));
}

/**
 * Extract interesting metadata from mix descriptions and full content
 * Returns array of badge-worthy details, capped at MAX_BADGES
 */
export function extractMetadata(description, content = '', derivedGenres = []) {
  // Frontmatter such as a bare `genres:` parses to null, which a default
  // parameter does not catch, and a stray string would spread into characters.
  const derived = Array.isArray(derivedGenres) ? derivedGenres : [];
  // Derived genres come from the tracklist rather than the copy, so a year with
  // no description still has badges. Years whose liner notes are not written yet
  // have nothing for the keyword passes below to find.
  if (!description) return dedupe(derived).slice(0, MAX_BADGES);

  const badges = [];
  const combinedText = `${description} ${content}`.toLowerCase();
  const lowerDesc = description.toLowerCase();

  // Extract rarity markers from description only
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

  // Extract genres from combined text
  const genres = [];
  metadataConfig.genres.forEach(({ keywords, badge }) => {
    if (containsKeyword(combinedText, keywords)) {
      genres.push(badge);
    }
  });
  badges.push(...genres);

  // Extract recording metadata from combined text
  metadataConfig.recording.forEach(({ keywords, exclude, badge }) => {
    if (containsKeyword(combinedText, keywords) && !containsExclude(combinedText, exclude)) {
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
