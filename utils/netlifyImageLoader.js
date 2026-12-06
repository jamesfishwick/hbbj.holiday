// Netlify Image CDN loader for `next/image` under `output: 'export'`.
//
// A static export ships no server, so Next cannot resize images at request time.
// Netlify serves `/.netlify/images` on the same origin and does the resizing and
// format negotiation there, which is what restores a real srcset.
//
// Outside Netlify (local `next start`, or any other host) that endpoint does not
// exist, so the original asset is returned unchanged rather than 404ing.
const NETLIFY_IMAGE_ENDPOINT = '/.netlify/images';

export default function netlifyImageLoader({ src, width, quality }) {
  // Remote sources are already served by someone else; leave them alone.
  if (/^https?:\/\//.test(src)) {
    return src;
  }

  if (process.env.NEXT_PUBLIC_IMAGE_CDN !== 'netlify') {
    return src;
  }

  const params = new URLSearchParams({
    url: src,
    w: String(width),
    q: String(quality || 75),
  });

  return `${NETLIFY_IMAGE_ENDPOINT}?${params}`;
}
