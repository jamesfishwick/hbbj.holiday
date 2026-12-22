import { describe, expect, test } from '@jest/globals';
import { render } from '@testing-library/react';
import { SEO } from '../../components/common/Seo/Seo';

// next/head hoists its children into the document head through a side channel
// that does not run under jsdom, so render them in place to inspect them.
jest.mock('next/head', () => ({
  __esModule: true,
  default: ({ children }) => <>{children}</>,
}));

const graph = (container) =>
  JSON.parse(container.querySelector('script[type="application/ld+json"]').textContent)['@graph'];

describe('SEO', () => {
  test('marks a page noindex only when asked', () => {
    const { container, rerender } = render(<SEO title="x" />);
    expect(container.querySelector('meta[name="robots"]').getAttribute('content')).toMatch(
      /^index,/
    );
    rerender(<SEO title="x" noindex />);
    expect(container.querySelector('meta[name="robots"]').getAttribute('content')).toBe(
      'noindex, follow'
    );
  });

  test('describes no FAQ and no site search, since the page has neither', () => {
    const { container } = render(<SEO title="x" />);
    const types = graph(container).map((node) => node['@type']);
    expect(types).not.toContain('FAQPage');
    expect(graph(container).find((n) => n['@type'] === 'WebSite')).not.toHaveProperty(
      'potentialAction'
    );
  });

  test('keeps the organization logo the same on every page', () => {
    const { container } = render(<SEO title="2025" image="/2025/2025.jpg" slug="2025" article />);
    const org = graph(container).find((n) => n['@type'] === 'Organization');
    expect(org.logo.url).not.toContain('/2025/');
  });

  test('uses the image alt text when one is given', () => {
    const { container } = render(<SEO title="2025" imageAlt="HBBJ 2025 cover art" />);
    expect(container.querySelector('meta[property="og:image:alt"]').getAttribute('content')).toBe(
      'HBBJ 2025 cover art'
    );
  });

  test('ships no placeholder verification tag in a production render', () => {
    // The tag only ever rendered in production, so a test-env render proves nothing.
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { container } = render(<SEO title="x" />);
      // The analytics script shares that branch, so its presence shows the branch ran.
      expect(container.querySelector('script[src*="plausible.io"]')).not.toBeNull();
      expect(container.querySelector('meta[name="google-site-verification"]')).toBeNull();
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
