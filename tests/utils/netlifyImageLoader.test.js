/**
 * @jest-environment node
 */
// The loader reads NEXT_PUBLIC_IMAGE_CDN at module scope on every call, so the
// variable is set per test rather than at import time.
const ORIGINAL = process.env.NEXT_PUBLIC_IMAGE_CDN;

describe('netlifyImageLoader', () => {
  let loader;

  beforeAll(async () => {
    loader = (await import('../../utils/netlifyImageLoader.js')).default;
  });

  afterEach(() => {
    if (ORIGINAL === undefined) {
      delete process.env.NEXT_PUBLIC_IMAGE_CDN;
    } else {
      process.env.NEXT_PUBLIC_IMAGE_CDN = ORIGINAL;
    }
  });

  test('builds a CDN url with width and quality when the CDN is enabled', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN = 'netlify';

    expect(loader({ src: '/_next/static/media/2025.abc.jpg', width: 640, quality: 80 })).toBe(
      '/.netlify/images?url=%2F_next%2Fstatic%2Fmedia%2F2025.abc.jpg&w=640&q=80'
    );
  });

  test('defaults quality to 75 when none is given', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN = 'netlify';

    expect(loader({ src: '/a.jpg', width: 1200 })).toBe(
      '/.netlify/images?url=%2Fa.jpg&w=1200&q=75'
    );
  });

  test('emits a distinct url per width, which is what makes a srcset real', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN = 'netlify';

    const urls = [16, 32, 64, 640].map((width) => loader({ src: '/a.png', width }));

    expect(new Set(urls).size).toBe(4);
    expect(urls[0]).toContain('&w=16&');
    expect(urls[3]).toContain('&w=640&');
  });

  test('returns the source untouched when the CDN is not enabled', () => {
    delete process.env.NEXT_PUBLIC_IMAGE_CDN;

    expect(loader({ src: '/_next/static/media/2025.abc.jpg', width: 640 })).toBe(
      '/_next/static/media/2025.abc.jpg'
    );
  });

  test('returns the source untouched for any other CDN value', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN = 'vercel';

    expect(loader({ src: '/a.jpg', width: 640 })).toBe('/a.jpg');
  });

  test('passes remote urls through even when the CDN is enabled', () => {
    process.env.NEXT_PUBLIC_IMAGE_CDN = 'netlify';

    expect(loader({ src: 'https://example.com/a.jpg', width: 640 })).toBe(
      'https://example.com/a.jpg'
    );
    expect(loader({ src: 'http://example.com/a.jpg', width: 640 })).toBe(
      'http://example.com/a.jpg'
    );
  });
});
