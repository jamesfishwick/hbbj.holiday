import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

// Stand in for the Image wrapper so this suite stays about MarkdownImage's own
// contract: the props it forwards. The real wrapper is covered by next/image.
jest.mock('../../components/common', () => ({
  Image: ({ alt, className, sizes }) => (
    <span
      role="img"
      aria-label={alt}
      className={className}
      data-sizes={sizes}
      data-testid="markdown-image"
    />
  ),
}));

// The component under test, not a local copy of it. A test that builds its own
// subject asserts nothing about the shipped one.
const { MarkdownImage } = require('../../pages/mix/[slug]');

describe('MarkdownImage', () => {
  test('is the component the mix page exports', () => {
    expect(typeof MarkdownImage).toBe('function');
  });

  test('forwards alt text', () => {
    render(<MarkdownImage alt="Test Image" src="2025.jpg" />);
    expect(screen.getByLabelText('Test Image')).toBeInTheDocument();
  });

  test('forwards the className the mix page sets', () => {
    render(<MarkdownImage alt="Test" src="2025.jpg" />);
    expect(screen.getByTestId('markdown-image')).toHaveClass('w-full', 'h-auto');
  });

  test('forwards responsive sizes so the loader is asked for narrow widths', () => {
    render(<MarkdownImage alt="Test" src="2025.jpg" />);
    expect(screen.getByTestId('markdown-image')).toHaveAttribute(
      'data-sizes',
      '(max-width: 768px) 100vw, 736px'
    );
  });
});
