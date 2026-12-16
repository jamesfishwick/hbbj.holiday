const normalize = (value) => value.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

// Only extract the explicit section and standalone bold track headings. Unknown
// formats stay in the original Markdown rather than silently losing prose.
export function extractLinerNotes(content, tracks = []) {
  const section = /^## Track-by-Track\s*$/m.exec(content);
  if (!section) return null;
  const start = section.index + section[0].length;
  const remaining = content.slice(start);
  const end = remaining.search(/^#{1,2} /m);
  const body = end < 0 ? remaining : remaining.slice(0, end);
  const headings = [...body.matchAll(/^\*\*(.+)\*\*[ \t]*\r?$/gm)];
  if (!headings.length || body.slice(0, headings[0].index).trim()) return null;

  // Some years write artist first. Infer display order from exact matches;
  // unmatched labels can still be typeset without granting playback controls.
  const artistFirst =
    headings.filter((heading) =>
      tracks.some(
        (track) =>
          normalize(heading[1]) ===
          normalize(`${track.singer || track.artist || ''} - ${track.name}`)
      )
    ).length >
    headings.length / 2;

  const notes = headings.map((heading, index) => {
    const label = heading[1];
    const matches = tracks.flatMap((track, trackIndex) => {
      const artist = track.singer || track.artist || '';
      return [`${track.name} - ${artist}`, `${artist} - ${track.name}`].some(
        (candidate) => normalize(candidate) === normalize(label)
      )
        ? [trackIndex]
        : [];
    });
    // Ambiguous or edited titles remain readable, but never play a guessed song.
    const trackIndex = matches.length === 1 ? matches[0] : null;
    const track = trackIndex === null ? null : tracks[trackIndex];
    const separator = artistFirst ? label.indexOf(' - ') : label.lastIndexOf(' - ');
    const parts =
      separator < 0 ? [label, null] : [label.slice(0, separator), label.slice(separator + 3)];
    const [fallbackTitle, fallbackArtist] = artistFirst && separator >= 0 ? parts.reverse() : parts;
    return {
      title: track?.name || fallbackTitle,
      artist: track ? track.singer || track.artist : fallbackArtist,
      trackIndex,
      content: body
        .slice(heading.index + heading[0].length, headings[index + 1]?.index ?? body.length)
        .trim(),
    };
  });
  const aliases = {
    "The Bells of St. Mary's": "The Bells of St. Mary's - 45 Version",
    'I Want To Come Home For Christmas': 'I Want To Come Home For Christmas - Long Version',
    'Auld Lang Syne': 'Auld Lang Syne - Live at the Fillmore East, NY - 12/31/69 - 2nd Set',
    'Jingle Bells': 'Jingle Bells - Remastered',
    'Santa Claus Is Coming To Town': 'Santa Claus Is Coming To Town - 2002 Version',
    'Christmas Morning': 'Christmas Morning - 2018 master',
  };
  const artistAliases = {
    'Wild Billy Childish': 'Wild Billy Childish & The Musicians Of The British Empire',
    'Luther "Guitar Junior" Johnson': 'Luther "Guitar Junior" Johnson & The Magic Rockers',
    'Dean & Britta, Sonic Boom': 'Dean & Britta, Sonic Boom, Dean Wareham, Britta Phillips',
    'Bruce Haack': 'Bruce Haak',
  };
  for (const note of notes) {
    if (note.trackIndex !== null) continue;
    const candidates = tracks.flatMap((track, index) =>
      normalize(track.name) === normalize(aliases[note.title] || note.title) &&
      normalize(track.singer || track.artist || '') ===
        normalize(artistAliases[note.artist] || note.artist || '')
        ? [index]
        : []
    );
    if (candidates.length === 1) note.trackIndex = candidates[0];
  }
  const intro = content.slice(0, section.index);
  const cover = /!\[([^\]]*)\]\(([^)]+)\)/.exec(intro);
  return {
    cover: cover ? { alt: cover[1], src: cover[2] } : null,
    introduction: intro
      .replace(/^## Listen Now[ \t]*$/m, '')
      .replace(cover?.[0] || /$^/, '')
      .trim(),
    entries: tracks.map((track, trackIndex) => ({
      title: track.name,
      artist: track.singer || track.artist,
      trackIndex,
      content: notes
        .filter((note) => note.trackIndex === trackIndex)
        .map((note) => note.content)
        .join('\n\n'),
    })),
    unresolved: notes.filter((note) => note.trackIndex === null),
    intro: content.slice(0, section.index),
    outro: end < 0 ? '' : remaining.slice(end),
    notes,
    coversPlaylist:
      tracks.length > 0 &&
      tracks.every((_, index) => notes.some((note) => note.trackIndex === index)),
  };
}
