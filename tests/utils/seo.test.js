/**
 * @jest-environment node
 */
import { mixDescription, mixTitle } from '../../utils/seo.js';

const track = (singer) => ({ name: 'Song', singer });

describe('mixTitle', () => {
  test('names the year as a Christmas mix', () => {
    expect(mixTitle('2025')).toBe('2025 Christmas Mix');
  });
});

describe('mixDescription', () => {
  test('keeps a real description untouched, however short', () => {
    const description = 'Jing Jing A Ling! Let me know what rings your bell.';
    expect(mixDescription({ year: '2014', description, playlist: [track('A')] })).toBe(description);
  });

  test('replaces the "HBBJ <year>" placeholder with the artists on the tracklist', () => {
    const playlist = ['Fred Waring', 'Califone', 'Vince Guaraldi'].map(track);
    expect(mixDescription({ year: '2006', description: 'HBBJ 2006', playlist })).toBe(
      'The 2006 Happy Birthday Baby Jesus Christmas mix: 3 tracks from Fred Waring, Califone and Vince Guaraldi.'
    );
  });

  test('names four artists, then says there are more', () => {
    const playlist = ['A', 'B', 'C', 'D', 'E'].map(track);
    expect(mixDescription({ year: '2007', description: '', playlist })).toBe(
      'The 2007 Happy Birthday Baby Jesus Christmas mix: 5 tracks from A, B, C, D and more.'
    );
  });

  test('counts every track but names each artist once, skipping unknowns', () => {
    const playlist = ['A', 'A', 'Unknown', ''].map(track);
    expect(mixDescription({ year: '2008', description: undefined, playlist })).toBe(
      'The 2008 Happy Birthday Baby Jesus Christmas mix: 4 tracks from A.'
    );
  });

  test('falls back to a plain sentence when there is no tracklist', () => {
    expect(mixDescription({ year: '2009', description: 'HBBJ 2009', playlist: null })).toBe(
      'The 2009 Happy Birthday Baby Jesus Christmas mix.'
    );
  });
});
