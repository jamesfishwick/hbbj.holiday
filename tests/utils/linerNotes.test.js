import { extractLinerNotes } from '../../utils/linerNotes.mjs';

const tracks = [
  { name: 'Snow - Alternate Version', singer: 'Harry Nilsson' },
  { name: 'I Like Christmas', singer: 'Bruce Haack' },
];

test('maps song-first and artist-first headings by identity rather than position', () => {
  const result = extractLinerNotes(
    'Intro\n\n## Track-by-Track\n\n**Bruce Haack - I Like Christmas**\nA _story_.\n\n**Snow - Alternate Version - Harry Nilsson**\nAnother paragraph.\n\n## Credits\nThank you.',
    tracks
  );
  expect(result.notes.map((note) => note.trackIndex)).toEqual([1, 0]);
  expect(result.notes[1].title).toBe('Snow - Alternate Version');
  expect(result.notes[0].content).toBe('A _story_.');
  expect(result.intro.trim()).toBe('Intro');
  expect(result.outro).toBe('## Credits\nThank you.');
  expect(result.coversPlaylist).toBe(true);
});

test('retains unmatched writing without attaching a playback action or hiding the tracklist', () => {
  const result = extractLinerNotes(
    '## Track-by-Track\n\n**Different recording**\nKeep this.\n\nA second paragraph.',
    tracks
  );
  expect(result.notes[0]).toMatchObject({
    title: 'Different recording',
    trackIndex: null,
    content: 'Keep this.\n\nA second paragraph.',
  });
  expect(result.coversPlaylist).toBe(false);
});

test('falls back to original Markdown for missing or unsupported sections', () => {
  expect(extractLinerNotes('An older mix.')).toBeNull();
  expect(extractLinerNotes('## Track-by-Track\nAn introduction\n\n**Song**\nStory.')).toBeNull();
});

test('does not bind an ambiguous repeated recording', () => {
  const result = extractLinerNotes(
    '## Track-by-Track\n\n**I Like Christmas - Bruce Haack**\nStory.',
    [tracks[1], tracks[1]]
  );
  expect(result.notes[0].trackIndex).toBeNull();
  expect(result.coversPlaylist).toBe(false);
});
