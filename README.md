# Happy Birthday Baby Jesus 🎄

[![Netlify Status](https://api.netlify.com/api/v1/badges/894eedac-f1b5-4686-9fc1-702429c02b78/deploy-status)](https://app.netlify.com/sites/epic-goldwasser-5d43ce/deploys)

Annual Christmas music compilation curated by Sir Lord Selector.

## Live Site

🔗 **https://hbbj.holiday**

## Tech Stack

- **Framework**: Next.js 12.0.7
- **Styling**: Tailwind CSS 2.2.19
- **Linting & Formatting**: Biome 2.3.8
- **Deployment**: Netlify
- **Node**: 20.18.2

## Development

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build

# Export static site
npm run export

# Lint and format
npm run lint
npm run lint:fix
npm run format
```

## Deployment

The site automatically deploys to Netlify when changes are pushed to the `master` branch.

Build command: `node scripts/generate-sitemap.mjs && npm run build && npx next export`

## Music Compilations

Each year features a unique playlist of eclectic Christmas and holiday-themed music tracks, one a year since 2006.

## Spotify

Years that have a Spotify playlist carry its id in their frontmatter and render
an embed from it. Years built from local audio play in the site's own waveform
player instead, and a year with both shows both.

`pnpm spotify:match` searches Spotify for every track and records what it found,
which is where the "24 on Spotify" line on a tracklist comes from. It needs
credentials from https://developer.spotify.com/dashboard in a `.env` file, it is
read-only, and it runs locally rather than in the build.

See `scripts/README.md`.
