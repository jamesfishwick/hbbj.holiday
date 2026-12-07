/** @type {import('next').NextConfig} */

// Without the CDN flag the image loader returns every asset untouched, so each
// srcset candidate points at the same full-size original. That output renders
// correctly and weighs several times what it should, which makes it invisible
// to a smoke test. Fail the build instead of shipping it.
if (process.env.NETLIFY && process.env.NEXT_PUBLIC_IMAGE_CDN !== 'netlify') {
  throw new Error(
    'NEXT_PUBLIC_IMAGE_CDN must be "netlify" for a deployed build. Without it ' +
      'every next/image srcset entry resolves to the unresized original.'
  );
}

const nextConfig = {
  // Emits a fully static site into `out`. There is no `next export` step as of
  // Next 14, and `next start` refuses to serve this output.
  output: 'export',

  images: {
    // A static export has no server to resize images at request time, so sizing
    // is delegated to a CDN endpoint. The loader decides whether one is there.
    loader: 'custom',
    loaderFile: './utils/netlifyImageLoader.js',
  },

  reactStrictMode: true,
};

module.exports = nextConfig;
