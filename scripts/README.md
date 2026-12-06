# Scripts

The Spotify and waveform scripts run locally and commit their output, so the
Netlify build needs no credentials and no audio decoder. `generate-search-data`
and `generate-sitemap` do run in the build, from `prebuild` in `package.json`.

## Waveform peaks

```
pnpm peaks            # every year
node scripts/generate-waveform-peaks.mjs 2006
```

Decodes `public/<year>/*.mp3|m4a` with ffmpeg and writes 500 amplitude points
per track to `content/mixes/<year>/peaks.json`. The player draws its waveform
from this, so no audio is fetched until someone presses play. Re-run it after
adding or replacing audio.

Needs `ffmpeg` on PATH.

## Spotify track matching

```
pnpm spotify:match          # every year, writes content/mixes/<year>/spotify.json
pnpm spotify:report         # list the weak and missing matches to review
node --env-file=.env scripts/spotify/match-tracks.mjs 2006
node scripts/spotify/match-tracks.mjs --list    # parse check, no credentials
```

Searches Spotify for every track and records what it found, which is where the
"24 on Spotify" line and the per-row markers come from. It is read-only: it
creates nothing on the account and never writes to a tracklist.

Put `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in `.env`. The client
credentials flow is enough, because search needs no user.

Matching is fuzzy, so review before trusting it. Covers, live takes and
remasters all score well against the wrong recording, which is why every row
carries a confidence and `spotify:report` prints the ones worth a look.

## Pulling a tracklist out of a Spotify playlist

```
node --env-file=.env scripts/spotify/fetch-playlist-tracks.mjs
```

Reads a playlist and prints frontmatter `tracklist:` YAML to paste into a year's
markdown. This is how 2022, 2024 and 2025 got their tracks. Edit the `PLAYLISTS`
array at the top to point it at a new year.

Only needed for a year that exists on Spotify first. A year with local audio
gets its tracklist from the m3u8 instead.

## Where a year's tracks come from

A year with local audio keeps its tracklist in `content/mixes/<year>/<year>.m3u8`,
which is also the source of track order and the `#EXTINF` durations the site
shows. Nothing should ever write to those files.

A year that exists only on Spotify carries its tracks in the markdown
frontmatter instead, so they stay searchable without audio:

```yaml
spotifyPlaylistId: "5yCN0I5d1CNA16U6Mt298W"
tracklist:
  - name: "Zat You Santa Claus"
    artist: "Buster Poindexter And His Banshees Of Blue"
```

`spotifyPlaylistId` is what renders the embed. Which players a year offers is
derived from these two facts, so a year gains the native player by gaining
audio and gains the embed by gaining an id.

## Search index and sitemap

```
pnpm generate-search
node scripts/generate-sitemap.mjs
```

Both run in the Netlify build, ahead of `next build`, from `prebuild`.
