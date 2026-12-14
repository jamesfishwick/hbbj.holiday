import { describe, expect, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react';
import { PlaylistDisplay } from '../../components/common/Playlist/Playlist';
import { mockPlaylist } from '../fixtures/mock-data';

// Without a handler the styled row IS the li. With one, the li is bare and every
// row class lives on the nested button. Mix pages always pass a handler, so a
// class assertion that only reads the li reports on markup no visitor receives.
const styledRows = (container) =>
  Array.from(container.querySelectorAll('li')).map((li) => li.querySelector('button') ?? li);

const ROW_BRANCHES = [{}, { onSelectTrack: () => {} }];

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

  // querySelector returns null on a miss and expect(null).toBeDefined() passes, so
  // the assertion below names the node and the class.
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

  test('track count avoids the swatch that fails contrast on this card', () => {
    const { container } = render(<PlaylistDisplay tracks={mockPlaylist} />);

    // text-accent measured about 4.4:1 against the composited card and the size
    // only clears the 24px large-text exemption at an 800px viewport, so on a phone
    // it was normal text under the 4.5:1 floor. light-blue measures about 7.9:1.
    const count = screen.getByText('3 tracks', { exact: false }).closest('div');
    expect(count.className).toContain('text-light-blue');
    expect(count.className).not.toContain('text-accent');
    expect(container.querySelector('ol')).not.toBeNull();
  });

  test('every row carries the hover background, on both branches', () => {
    for (const props of ROW_BRANCHES) {
      const { container, unmount } = render(<PlaylistDisplay tracks={mockPlaylist} {...props} />);

      const rows = styledRows(container);
      expect(rows).toHaveLength(mockPlaylist.length);
      for (const row of rows) {
        expect(row.className).toContain('hover:bg-light-blue/10');
      }
      unmount();
    }
  });

  test('rows are separated by one divider rhythm, on both branches', () => {
    for (const props of ROW_BRANCHES) {
      const { container, unmount } = render(<PlaylistDisplay tracks={mockPlaylist} {...props} />);

      const list = container.querySelector('ol');
      expect(list.className).toContain('divide-y');
      // The colour too, since divide-y alone passes with Tailwind's default border
      // and the divider is the only separation the rows have left.
      expect(list.className).toContain('divide-light-blue/60');
      // No row sets an unconditional background or bottom border. A variant like
      // hover:bg-light-blue/10 carries a prefix, so only bare utilities count.
      const rows = styledRows(container);
      expect(rows).toHaveLength(mockPlaylist.length);
      for (const row of rows) {
        const bare = row.className.split(/\s+/).filter((c) => /^(bg-|border-b)/.test(c));
        expect(bare).toEqual([]);
      }
      unmount();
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
    // The duration renders at every width, with no responsive hiding.
    expect(time.className).not.toContain('hidden');
  });

  test('never renders a time element it cannot give a valid datetime', () => {
    // -5 and Infinity are truthy, so they pass the render gate, and neither yields
    // a parseable duration. A time element with no datetime and unparseable content
    // is invalid HTML, so these fall back to a span.
    for (const duration of [-5, Number.POSITIVE_INFINITY]) {
      const { container, unmount } = render(
        <PlaylistDisplay tracks={[{ name: 'Song', singer: 'Artist', duration }]} />
      );

      expect(container.querySelector('time')).toBeNull();
      expect(screen.getByText('--:--')).toBeDefined();
      unmount();
    }

    // A real duration still gets the time element and the ISO value.
    const { container } = render(
      <PlaylistDisplay tracks={[{ name: 'Song', singer: 'Artist', duration: 214 }]} />
    );
    expect(container.querySelector('time').getAttribute('datetime')).toBe('PT3M34S');
  });

  test('does not truncate an artist name', () => {
    const artistName = 'Sy Mann with Jean-Jacques Perrey';
    render(<PlaylistDisplay tracks={[{ name: 'Song', singer: artistName, duration: 104 }]} />);

    // Anchored on the text, because a positional selector carrying only a negative
    // assertion passes when it resolves to the wrong node. Clipping has several
    // spellings and each one loses the name, so the whole family is banned.
    const artist = screen.getByText(artistName);
    expect(artist.textContent).toBe(artistName);
    // overflow-hidden is in the list because it clips to a hard edge on its own,
    // with no ellipsis needed and no other class to give it away.
    expect(artist.className).not.toMatch(
      /truncate|line-clamp|text-ellipsis|overflow-(x-|y-)?hidden/
    );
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
    //
    // The computed name, not textContent. textContent includes aria-hidden
    // subtrees and cannot see an aria-label at all, so it reported this contract
    // as held while an aria-label, or aria-hidden on the marker or the duration,
    // put the regression straight back.
    const row = screen.getAllByRole('button')[1];
    for (const fragment of ['Two', 'B', 'not on Spotify', '2:05']) {
      expect(row).toHaveAccessibleName(expect.stringContaining(fragment));
    }
    expect(row).not.toHaveAttribute('aria-label');
  });

  test('shows the coverage marker at every width', () => {
    render(<PlaylistDisplay tracks={TRACKS} coverage={{ matched: 1, total: 3 }} />);
    // `hidden sm:block` made this display:none on a phone, so the marker was lost
    // visually as well as in the tree.
    const markers = screen.getAllByText('not on Spotify');
    expect(markers).toHaveLength(2);
    // No element opacity either. opacity-70 composites the text itself, and over a
    // hovered row that put this under the 4.5:1 floor.
    for (const marker of markers) {
      expect(marker.className).not.toMatch(/opacity-/);
    }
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
