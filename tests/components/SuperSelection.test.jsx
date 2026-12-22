import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { SuperSelection } from '../../components/common/SuperSelection/SuperSelection';

describe('SuperSelection', () => {
  test('names the section by its heading and embeds the playlist', () => {
    render(<SuperSelection title="The HBBJ Super-Selection" playlistId="abc123" />);
    expect(screen.getByRole('region', { name: 'The HBBJ Super-Selection' })).toBeInTheDocument();
    expect(screen.getByTitle('The HBBJ Super-Selection on Spotify').getAttribute('src')).toContain(
      'abc123'
    );
  });

  test('links to the playlist for people who would rather use the app', () => {
    render(<SuperSelection title="x" playlistId="abc123" />);
    expect(screen.getByRole('link', { name: 'Open in Spotify' })).toHaveAttribute(
      'href',
      'https://open.spotify.com/playlist/abc123'
    );
  });

  test('keeps a trailing year range together so it cannot break at the hyphen', () => {
    render(
      <SuperSelection
        title="The Happy Birthday Baby Jesus Super-Selection (2006-2026)"
        playlistId="abc123"
      />
    );
    const heading = screen.getByRole('heading', {
      name: 'The Happy Birthday Baby Jesus Super-Selection (2006-2026)',
    });
    expect(heading.querySelector('.whitespace-nowrap')).toHaveTextContent('(2006-2026)');
  });

  test('renders nothing without a playlist id', () => {
    const { container } = render(<SuperSelection title="x" />);
    expect(container).toBeEmptyDOMElement();
  });
});
