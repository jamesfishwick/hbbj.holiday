// Image loader for `next/image` under `output: 'export'`.
//
// A static export has no server, so Next cannot resize images at request time.
// The work is delegated to a CDN endpoint on the same origin. Whether that
// endpoint exists is decided by NEXT_PUBLIC_IMAGE_CDN at BUILD time: the value
// is inlined and frozen into the emitted HTML, so it describes the build rather
// than whoever ends up serving the output. A build made with the flag set emits
// /.netlify/images URLs that only resolve behind Netlify's Image CDN.
//
// With the flag unset the original asset is returned untouched, which means a
// srcset whose candidates are all the same full-size file. That degraded output
// is shaped exactly like working output, so next.config.js refuses a production
// build on Netlify that would produce it.
const NETLIFY_IMAGE_ENDPOINT = '/.netlify/images';

export default function netlifyImageLoader({ src, width, quality }) {
  // Remote URLs are not proxied through the CDN here, so they pass through.
  if (/^https?:\/\//.test(src)) {
    return src;
  }

  if (process.env.NEXT_PUBLIC_IMAGE_CDN !== 'netlify') {
    return src;
  }

  const params = new URLSearchParams({
    url: src,
    w: String(width),
    // `quality` is optional in next/image's loader contract. 75 matches Next's
    // own default, and an explicit 0 is treated as unset by design.
    q: String(quality || 75),
  });

  return `${NETLIFY_IMAGE_ENDPOINT}?${params}`;
}
