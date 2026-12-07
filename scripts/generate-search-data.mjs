import fs from 'node:fs';
import path from 'node:path';
import { getSortedMixes } from '../utils/mixes.mjs';

/**
 * Generate search data from all mixes for client-side search
 */
export async function generateSearchData() {
  try {
    const mixes = await getSortedMixes();

    // Extract searchable data from each mix
    const searchData = mixes.map((mix) => ({
      id: mix.slug,
      title: mix.frontmatter.title,
      description: mix.frontmatter.description || '',
      // Include first 500 chars of content for search (avoid huge payloads)
      contentPreview: mix.content ? mix.content.substring(0, 500) : '',
      tracks: mix.playlist
        ? mix.playlist.map((track) => ({
            name: track.name,
            artist: track.singer,
          }))
        : [],
    }));

    // Served at /search-data.json, so it has to land in the public directory.
    // Overridable so tests can write somewhere disposable instead of deleting
    // the real index out from under the running site.
    const outputPath =
      process.env.SEARCH_DATA_OUTPUT || path.join(process.cwd(), 'public', 'search-data.json');
    fs.writeFileSync(outputPath, JSON.stringify(searchData, null, 2), 'utf8');

    // Logged unconditionally: a redirected destination is exactly the thing a
    // build log needs to show, and gating it on NODE_ENV hid it in production.
    console.log(`Search data generated: ${searchData.length} mixes indexed`);
    console.log(`  Output: ${outputPath}`);

    return { outputPath, count: searchData.length };
  } catch (err) {
    console.error('Error generating search data:', err);
    process.exit(1);
  }
}

// Only self-run as a script. Importing it (from a test) should not write.
if (import.meta.url === `file://${process.argv[1]}`) {
  generateSearchData();
}
