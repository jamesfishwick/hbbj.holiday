import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { PlaylistDisplay } from '../../components/common/Playlist/Playlist';
import { mockPlaylist } from '../fixtures/mock-data';

describe('PlaylistDisplay Component', () => {
  test('happy path renders playlist with tracks', () => {
    render(<PlaylistDisplay tracks={mockPlaylist} />);

    expect(screen.getByText('Tracklist')).toBeDefined();
    expect(screen.getByText('3 tracks')).toBeDefined();
    expect(screen.getByText('Silent Night')).toBeDefined();
    expect(screen.getByText('Bing Crosby')).toBeDefined();
  });

  test('renders all tracks in order', () => {
    render(<PlaylistDisplay tracks={mockPlaylist} />);

    const trackElements = screen.getAllByText(/Silent Night|White Christmas|Jingle Bells/);
    expect(trackElements.length).toBeGreaterThanOrEqual(3);
  });

  test('displays track numbers correctly', () => {
    render(<PlaylistDisplay tracks={mockPlaylist} />);

    expect(screen.getByText('01')).toBeDefined();
    expect(screen.getByText('02')).toBeDefined();
    expect(screen.getByText('03')).toBeDefined();
  });

  test('displays track count correctly', () => {
    render(<PlaylistDisplay tracks={mockPlaylist} />);

    expect(screen.getByText('3 tracks')).toBeDefined();
  });

  test('returns null when tracks is null', () => {
    const { container } = render(<PlaylistDisplay tracks={null} />);

    expect(container.firstChild).toBeNull();
  });

  test('returns null when tracks is undefined', () => {
    const { container } = render(<PlaylistDisplay tracks={undefined} />);

    expect(container.firstChild).toBeNull();
  });

  test('returns null when tracks is empty array', () => {
    const { container } = render(<PlaylistDisplay tracks={[]} />);

    expect(container.firstChild).toBeNull();
  });

  test('renders single track correctly', () => {
    const singleTrack = [mockPlaylist[0]];

    render(<PlaylistDisplay tracks={singleTrack} />);

    expect(screen.getByText('1 tracks')).toBeDefined();
    expect(screen.getByText('Silent Night')).toBeDefined();
    expect(screen.getByText('01')).toBeDefined();
  });

  test('renders many tracks correctly', () => {
    const manyTracks = Array.from({ length: 20 }, (_, i) => ({
      name: `Track ${i + 1}`,
      singer: `Artist ${i + 1}`,
      musicSrc: `/track${i + 1}.mp3`,
      cover: '/cover.jpg',
    }));

    render(<PlaylistDisplay tracks={manyTracks} />);

    expect(screen.getByText('20 tracks')).toBeDefined();
    expect(screen.getByText('Track 1')).toBeDefined();
    expect(screen.getByText('Track 20')).toBeDefined();
  });

  test('displays track with duration when provided', () => {
    const tracksWithDuration = [
      {
        ...mockPlaylist[0],
        duration: 180, // 3 minutes
      },
    ];

    render(<PlaylistDisplay tracks={tracksWithDuration} />);

    expect(screen.getByText('3:00')).toBeDefined();
  });

  test('formatDuration utility formats seconds correctly', () => {
    const tracksWithVariousDurations = [
      { name: 'Song 1', singer: 'Artist 1', duration: 65 }, // 1:05
      { name: 'Song 2', singer: 'Artist 2', duration: 125 }, // 2:05
      { name: 'Song 3', singer: 'Artist 3', duration: 0 }, // --:--
    ];

    render(<PlaylistDisplay tracks={tracksWithVariousDurations} />);

    expect(screen.getByText('1:05')).toBeDefined();
    expect(screen.getByText('2:05')).toBeDefined();
  });

  test('handles tracks without duration gracefully', () => {
    const tracksWithoutDuration = [
      {
        name: 'Song Without Duration',
        singer: 'Unknown Artist',
      },
    ];

    render(<PlaylistDisplay tracks={tracksWithoutDuration} />);

    expect(screen.getByText('Song Without Duration')).toBeDefined();
    expect(screen.getByText('Unknown Artist')).toBeDefined();
  });

  // querySelector returns null on a miss and expect(null).toBeDefined() passes,
  // so these three assert on the node itself and on a class the component
  // actually carries.
  test('card uses the site dark card language, not a light box', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const card = container.firstChild;
    expect(card.className).toContain('bg-teal');
    expect(card.className).toContain('border-teal');
    expect(card.className).toContain('rounded-lg');
    // A light surface on the dark page is what this replaced.
    for (const dead of ['bg-white', 'bg-surface', 'bg-cream']) {
      expect(card.className).not.toContain(dead);
    }
  });

  test('renders track artist and name in correct order', () => {
    const track = [
      {
        name: 'Amazing Song',
        singer: 'Famous Artist',
        musicSrc: '/song.mp3',
        cover: '/cover.jpg',
      },
    ];

    render(<PlaylistDisplay tracks={track} />);

    const nameElement = screen.getByText('Amazing Song');
    const artistElement = screen.getByText('Famous Artist');

    expect(nameElement).toBeDefined();
    expect(artistElement).toBeDefined();
  });

  test('handles long track names without breaking layout', () => {
    const longNameTrack = [
      {
        name: 'This is an extremely long track name that should be handled gracefully by the component',
        singer: 'Artist with a very long name that might cause layout issues',
        musicSrc: '/track.mp3',
        cover: '/cover.jpg',
      },
    ];

    render(<PlaylistDisplay tracks={longNameTrack} />);

    expect(
      screen.getByText(
        'This is an extremely long track name that should be handled gracefully by the component'
      )
    ).toBeDefined();
  });

  test('renders music note icon in header', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const svgIcon = container.querySelector('svg[aria-label="Music note icon"]');
    expect(svgIcon).not.toBeNull();
  });

  test('every row carries the hover background', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const rows = container.querySelectorAll('li');
    expect(rows).toHaveLength(mockPlaylist.length);
    for (const row of rows) {
      expect(row.className).toContain('hover:bg-light-blue/10');
    }
  });

  test('rows are separated by one divider rhythm, not per-row backgrounds', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const list = container.querySelector('ol');
    expect(list.className).toContain('divide-y');
    // The old design shaded every second row and ruled every fifth. Both are
    // gone, so no row sets an unconditional background or bottom border. A
    // variant like hover:bg-gray-50 carries a prefix, so only bare utilities
    // count here.
    for (const row of container.querySelectorAll('li')) {
      const bare = row.className.split(/\s+/).filter((c) => /^(bg-|border-b)/.test(c));
      expect(bare).toEqual([]);
    }
  });

  test('renders an ordered list with one item per track', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const list = container.querySelector('ol');
    expect(list).not.toBeNull();
    // Safari drops list semantics when list-style is none, so the role is explicit.
    expect(list.getAttribute('role')).toBe('list');
    expect(list.querySelectorAll('li')).toHaveLength(mockPlaylist.length);
  });

  test('hides the numeral from assistive tech, since the list conveys position', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const numeral = container.querySelector('li span');
    expect(numeral.textContent).toBe('01');
    expect(numeral.getAttribute('aria-hidden')).toBe('true');
  });

  test('renders a duration as a machine-readable time element', () => {
    const { container } = render(
      <PlaylistDisplay tracks={[{ name: 'Song', singer: 'Artist', duration: 214 }]} />
    );

    const time = container.querySelector('time');
    expect(time).not.toBeNull();
    expect(time.textContent).toBe('3:34');
    expect(time.getAttribute('datetime')).toBe('PT3M34S');
  });

  test('does not truncate an artist name', () => {
    const { container } = render(
      <PlaylistDisplay
        tracks={[{ name: 'Song', singer: 'Sy Mann with Jean-Jacques Perrey', duration: 104 }]}
      />
    );

    // Measured at 375px: truncating clipped 6 of 23 artists on the 2013 mix.
    const artist = container.querySelector('li p');
    expect(artist.textContent).toBe('Sy Mann with Jean-Jacques Perrey');
    expect(artist.className).not.toContain('truncate');
  });

  test('numeral and icon use the teal that reads on a dark card', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    // The contrast decision inverts with the surface. Measured against the
    // card: accent is 5.09 and accent-strong is 2.39, so the darker teal that
    // was required on a light card fails here.
    const numeral = container.querySelector('li span');
    expect(numeral.className).toContain('text-accent');
    expect(numeral.className).not.toContain('text-accent-strong');

    // Select the music note by its label. The Memphis shapes are svgs too and
    // render first, so a bare svg selector picks up the wrong element.
    const icon = container.querySelector('svg[aria-label="Music note icon"]');
    expect(icon).not.toBeNull();
    expect(icon.getAttribute('class')).toContain('text-accent');
  });

  test('keeps the duration visible at phone widths', () => {
    const { container } = render(
      <PlaylistDisplay tracks={[{ name: 'Song', singer: 'Artist', duration: 214 }]} />
    );

    // The duration used to carry `hidden sm:block`, so it disappeared on phones.
    const time = container.querySelector('time');
    expect(time.className).not.toContain('hidden');
  });

  test('pads track numbers with leading zero', () => {
    const nineTrackPlaylist = Array.from({ length: 9 }, (_, i) => ({
      name: `Track ${i + 1}`,
      singer: `Artist ${i + 1}`,
      musicSrc: `/track${i + 1}.mp3`,
      cover: '/cover.jpg',
    }));

    render(<PlaylistDisplay tracks={nineTrackPlaylist} />);

    expect(screen.getByText('01')).toBeDefined();
    expect(screen.getByText('09')).toBeDefined();
  });

  test('handles track numbers above 9 correctly', () => {
    const tenTrackPlaylist = Array.from({ length: 12 }, (_, i) => ({
      name: `Track ${i + 1}`,
      singer: `Artist ${i + 1}`,
      musicSrc: `/track${i + 1}.mp3`,
      cover: '/cover.jpg',
    }));

    render(<PlaylistDisplay tracks={tenTrackPlaylist} />);

    expect(screen.getByText('10')).toBeDefined();
    expect(screen.getByText('11')).toBeDefined();
    expect(screen.getByText('12')).toBeDefined();
  });
});
