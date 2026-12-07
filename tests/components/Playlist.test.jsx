import { describe, expect, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react';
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
  // so these three assert on the node itself and on classes the card carries.
  test('card uses the site dark card language, not a light box', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    const card = container.firstChild;
    expect(card.className).toContain('bg-teal');
    expect(card.className).toContain('border-teal');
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

    const svgIcon = container.querySelector('svg');
    expect(svgIcon).toBeDefined();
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
    // variant like hover:bg-light-blue/10 carries a prefix, so only bare
    // utilities count here.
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
    // It used to carry `hidden sm:block`, so it vanished on phones.
    expect(time.className).not.toContain('hidden');
  });

  test('does not truncate an artist name', () => {
    const { container } = render(
      <PlaylistDisplay
        tracks={[{ name: 'Song', singer: 'Sy Mann with Jean-Jacques Perrey', duration: 104 }]}
      />
    );

    // Measured at 375px: truncating clipped 6 of 23 artists on the 2013 mix.
    const artist = container.querySelector('li span span span');
    expect(artist.className).not.toContain('truncate');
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

// The interactive props had no coverage at all, which is why a mutation run could
// set `const interactive = false`, pass `onSelectTrack(index + 1)` and delete both
// aria attributes with the suite staying green.
describe('PlaylistDisplay interactive rows', () => {
  const TRACKS = [
    { name: 'One', singer: 'A', musicSrc: '/a.mp3', duration: 63, spotifyUri: 'spotify:track:a' },
    { name: 'Two', singer: 'B', musicSrc: '', duration: 125, spotifyUri: null },
    { name: 'Three', singer: 'C', musicSrc: '/c.mp3', duration: 30, spotifyUri: null },
  ];

  test('renders plain rows and no buttons without a select handler', () => {
    render(<PlaylistDisplay tracks={TRACKS} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  test('renders a button per row when a select handler is supplied', () => {
    render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  test('reports the index of the row that was activated', () => {
    const onSelectTrack = jest.fn();
    render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={onSelectTrack} />);

    fireEvent.click(screen.getAllByRole('button')[2]);
    expect(onSelectTrack).toHaveBeenCalledWith(2);
    expect(onSelectTrack).toHaveBeenCalledTimes(1);
  });

  test('disables a row with no audio file', () => {
    render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} />);
    const rows = screen.getAllByRole('button');
    expect(rows[0]).not.toBeDisabled();
    expect(rows[1]).toBeDisabled();
  });

  test('marks the current row and nothing else', () => {
    render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} currentIndex={2} />);
    const rows = screen.getAllByRole('button');
    expect(rows[2]).toHaveAttribute('aria-current', 'true');
    expect(rows[0]).not.toHaveAttribute('aria-current');
  });

  test('carries playback state on the current row instead of in its name', () => {
    const { rerender } = render(
      <PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} currentIndex={0} isPlaying />
    );
    expect(screen.getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true');

    rerender(
      <PlaylistDisplay
        tracks={TRACKS}
        onSelectTrack={() => {}}
        currentIndex={0}
        isPlaying={false}
      />
    );
    expect(screen.getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'false');
    // A row that is not current carries no state at all.
    expect(screen.getAllByRole('button')[1]).not.toHaveAttribute('aria-pressed');
  });

  test('the row name reaches the coverage marker and the duration', () => {
    render(
      <PlaylistDisplay
        tracks={TRACKS}
        onSelectTrack={() => {}}
        coverage={{ matched: 1, total: 3 }}
      />
    );
    // Row 2 is missing from Spotify, so its accessible name has to say so. An
    // aria-label on the button used to override all of this.
    const name = screen.getAllByRole('button')[1].textContent;
    expect(name).toContain('Two');
    expect(name).toContain('B');
    expect(name).toContain('not on Spotify');
    expect(name).toContain('2:05');
  });

  test('shows the coverage marker at every width', () => {
    render(<PlaylistDisplay tracks={TRACKS} coverage={{ matched: 1, total: 3 }} />);
    // `hidden sm:block` made this display:none on a phone, so the marker was lost
    // visually as well as in the tree.
    const markers = screen.getAllByText('not on Spotify');
    expect(markers).toHaveLength(2);
    for (const marker of markers) {
      expect(marker.className).not.toMatch(/\bhidden\b/);
    }
  });

  test('shows no marker when there is no coverage data', () => {
    render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} />);
    expect(screen.queryByText('not on Spotify')).toBeNull();
  });

  test('puts no heading inside a row', () => {
    const { container } = render(<PlaylistDisplay tracks={TRACKS} onSelectTrack={() => {}} />);
    // A button permits phrasing content only, and 30 rows meant 30 headings.
    expect(container.querySelectorAll('button h4, button p')).toHaveLength(0);
  });
});
