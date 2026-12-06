import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { SpotifyEmbed } from '../../components/common/SpotifyEmbed/SpotifyEmbed';

describe('SpotifyEmbed', () => {
  test('renders a titled iframe for the playlist', () => {
    render(<SpotifyEmbed playlistId="5yCN0I5d1CNA16U6Mt298W" title="HBBJ 2025 on Spotify" />);
    const frame = screen.getByTitle('HBBJ 2025 on Spotify');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toContain('5yCN0I5d1CNA16U6Mt298W');
  });

  test('defers loading, so the embed costs nothing until it is near the viewport', () => {
    render(<SpotifyEmbed playlistId="abc123" title="x" />);
    expect(screen.getByTitle('x')).toHaveAttribute('loading', 'lazy');
  });

  test('asks for no autoplay and no clipboard access', () => {
    render(<SpotifyEmbed playlistId="abc123" title="x" />);
    // autoplay is what let the embed start over the top of the native player.
    const allow = screen.getByTitle('x').getAttribute('allow');
    expect(allow).not.toContain('autoplay');
    expect(allow).not.toContain('clipboard-write');
    expect(allow).toContain('encrypted-media');
  });
});
