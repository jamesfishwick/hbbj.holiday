/** @type {import('next').NextConfig} */
const nextConfig = {
  // Netlify publishes the `out` directory. `next export` was removed in Next 14,
  // so the export is configured here instead of as a separate build step.
  output: 'export',

  images: {
    // A static export has no server to optimize images at request time, so the
    // work is handed to Netlify's Image CDN via the loader below.
    loader: 'custom',
    loaderFile: './utils/netlifyImageLoader.js',
  },

  reactStrictMode: true,
};

module.exports = nextConfig;
