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

  // Explicit aliases are keyed by the entire source heading so abbreviated
  // titles/artists are resolved before any heuristic title/artist split.
  const headingAliases = {
    "The Bells of St. Mary's - The Drifters": "The Bells of St. Mary's - 45 Version - The Drifters",
    'I Want To Come Home For Christmas - Marvin Gaye':
      'I Want To Come Home For Christmas - Long Version - Marvin Gaye',
    'Auld Lang Syne - Jimi Hendrix':
      'Auld Lang Syne - Live at the Fillmore East, NY - 12/31/69 - 2nd Set - Jimi Hendrix',
    'Jingle Bells - The Gladiators': 'Jingle Bells - Remastered - The Gladiators',
    'Santa Claus Is Coming To Town - The Revillos':
      'Santa Claus Is Coming To Town - 2002 Version - The Revillos',
    'Christmas Morning - Nikki Sudden, Johnny Fean, Simon Carmody':
      'Christmas Morning - 2018 master - Nikki Sudden, Johnny Fean, Simon Carmody',
    "Comanche (Link Wray's Christmas) - Wild Billy Childish":
      "Comanche (Link Wray's Christmas) - Wild Billy Childish & The Musicians Of The British Empire",
    'Merry Christmas Baby - Luther "Guitar Junior" Johnson':
      'Merry Christmas Baby - Luther "Guitar Junior" Johnson & The Magic Rockers',
    'Old Toy Trains - Dean & Britta, Sonic Boom':
      'Old Toy Trains - Dean & Britta, Sonic Boom, Dean Wareham, Britta Phillips',
    'Bruce Haack - I Like Christmas': 'Bruce Haak - I Like Christmas',
  };

  const notes = headings.map((heading, index) => {
    const rawLabel = heading[1];
    const label = headingAliases[rawLabel] || rawLabel;
    const matches = tracks.flatMap((track, trackIndex) => {
      const artist = track.singer || track.artist || '';
      return [`${track.name} - ${artist}`, `${artist} - ${track.name}`].some(
        (candidate) =>
          normalize(candidate) === normalize(label) || normalize(candidate) === normalize(rawLabel)
      )
        ? [trackIndex]
        : [];
    });
    const trackIndex = matches.length === 1 ? matches[0] : null;
    const track = trackIndex === null ? null : tracks[trackIndex];
    const split = label.split(' - ');
    const fallbackTitle = track
      ? track.name
      : split.length > 2
        ? split.slice(0, -1).join(' - ')
        : split[0];
    const fallbackArtist = track
      ? track.singer || track.artist
      : split.length > 1
        ? split.at(-1)
        : null;
    return {
      title: track?.name || fallbackTitle,
      artist: track ? track.singer || track.artist : fallbackArtist,
      trackIndex,
      content: body
        .slice(heading.index + heading[0].length, headings[index + 1]?.index ?? body.length)
        .trim(),
    };
  });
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
