# AGENTS.md

Traps that cost a mistake to find. Everything routine lives in `scripts/README.md`,
the `jest.config.js` comments, or the code itself.

## Adding a year

A year is three things, not one. Missing any of them fails in a way that looks
like something else.

**`content/mixes/<year>/<year>.md`** with frontmatter. The shape is a contract
read by `utils/mixes.mjs`, and it is not optional in the ways it appears:

- `date` is required. Without it the build dies in `prebuild` with
  `Cannot read properties of undefined (reading 'toLocaleDateString')`, because
  `getFormattedDate` formats `data.date` unguarded.
- `spotifyPlaylistId` is what renders the embed. A playlist link in the body
  does nothing; `pages/mix/[slug].js` reads the frontmatter field.
- `tracklist` is what makes the embed render at all. The embed sits inside the
  `{twoUp && ...}` block, and `twoUp` requires a non-empty tracklist, so a year
  with an id but no tracks shows no player.
- `description` feeds the homepage card and the search index, and SEO derives
  the canonical URL and the Article schema from the frontmatter.

**`content/assets/<year>.jpg`** for the homepage tile. `pages/index.jsx` does a
static `require()` per year, so a missing file fails the build with
`Cannot find module './<year>.jpg'`.

**`public/<year>/<year>.jpg`** for the social preview and the player artwork.
`pages/mix/[slug].js` sets the SEO image to `/<year>/<year>.jpg`, and
`useMixPlayer` reads the same path for the Media Session artwork.

The two paths are not interchangeable, and the third is easy to skip: a year
that exists only on Spotify has no `public/<year>/` directory, so its `og:image`
and Twitter card point at a URL that returns 404. Adding the file to
`content/assets/` is not a substitute.

`tests/utils/yearAssets.test.js` enforces both paths for every published year.
Run it before you assume a new year is wired up.

## Tracks

**`#EXTINF` lines read `Song - Artist`.** `splitTitle` in `utils/mixes.mjs`
splits at the rightmost ` - `, so the left side is the song. A line written
backwards files a song title as an artist, and that name then propagates into
the genre pipeline and the Spotify sidecar. It happened to 2014's
`Horace Williams - I'm Going Christmas Shopping`.

**Use `splitTitle`, never a hand-rolled split.** The separators are not
reliable: a title may contain ` - ` itself, and one may end in a dangling one.
Splitting on a bare hyphen truncates every name that contains one.

**A tracklist for a Spotify-only year comes from the playlist.**
`scripts/spotify/fetch-playlist-tracks.mjs` prints the frontmatter YAML. Edit its
`PLAYLISTS` array to point it at a new year. A year with local audio gets its
tracklist from the m3u8 instead, and nothing should write to those files.

**A year with audio gets its tracks from the m3u8, never the frontmatter.**
The m3u8 is the source of track order and the `#EXTINF` durations the site
shows.

## External lookups

**Verify a match against what was asked for.** A fuzzy search returns the best
result, not the right one, and taking it on faith silently mislabels a year.
`scripts/genres/lib/genres.mjs` compares the normalised matched name against
the name asked for and drops a diverging match; the same check belongs in any
new lookup. Namesakes are not rare: `Charlie Brown` (a Christmas novelty act)
matches `Charlie Brown Jr.` (a Brazilian rock band), and `Lucy van Pelt` matches
`advantage Lucy`.

**Put pure logic in a `lib/` module and test it.** The CLI entrypoints do
network and file I/O and are not worth testing directly; the logic underneath
is. `scripts/genres/lib/` and `scripts/spotify/lib/` are the pattern.

**A check that cannot fail is worse than no check.** If a script step swallows
its own error, or extracts its sample inside a pipeline whose exit status comes
from the last command, it reports success while measuring nothing. The
deployment check in `.github/workflows/verify-deploy.yml` refuses an empty
sample for exactly this reason.

## Comments

**A comment must say something true.** Several have shipped claims the code
contradicts, and a false comment is worse than none because the next reader
believes it. If a comment asserts a mechanism, a count, or a constraint, check
it still holds.

**No literal counts.** A mix lands every December, so a count of covers, years
or tracks rots on a schedule. `pages/mix/[slug].js` said "the 16 years that
have audio" when there were fifteen. Say the rule, not the number.

**Say why, not what.** A comment restating the line above it is an unowned
duplicate that rots the same way. State the constraint or the decision, and
skip the restatement.

**A comment that describes one file cannot be left contradicting another.**
Removing an `overflow-hidden` from a parent voids the comment in a child that
explains itself by it. When the coupling changes, update the other side.

## Before you finish

**Run the build.** `pnpm run build`. It runs `prebuild`, which regenerates the
search index and the sitemap, so a clean tree afterwards means the committed
copies match what the build produces.

**Check your work in the browser.** The project rule is Playwright, and the
e2e suite lives in `tests/e2e/`. `pnpm run start` serves the built output.

**Regenerate rather than hand-edit.** `public/search-data.json` and
`public/sitemap.xml` are build outputs. Edit the source and rebuild; a
hand-edit is overwritten on the next deploy, and the deployed site is what the
build produced, not what is committed.

## Committing

Conventional Commits with a scope: `fix(genres):`, `feat(mixes):`,
`chore(mixes):`. The body explains why the change was needed, not what the
diff shows, and names the failure it prevents.

A year of content is its own branch off `master`. Cover-art and tile styling
are a separate concern from adding a year, and a PR carrying both cannot be
reviewed as either.
