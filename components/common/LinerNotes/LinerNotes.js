import ReactMarkdown from 'react-markdown/with-html';

export default function LinerNotes({ notes, tracks, player, coverage }) {
  return (
    <section
      aria-labelledby="liner-notes-heading"
      className="relative mx-auto mt-10 mb-12 max-w-4xl"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b-3 border-teal pb-5">
        <h2 id="liner-notes-heading" className="font-festive text-4xl text-light-blue">
          Liner Notes
        </h2>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: explicit list role preserves Safari semantics with list-style none */}
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops unstyled list semantics */}
      <ol className="list-none m-0 p-0" role="list">
        {notes.map((note, index) => {
          const track = note.trackIndex === null ? null : tracks[note.trackIndex];
          const current = note.trackIndex !== null && player.currentIndex === note.trackIndex;
          const playing = current && player.isPlaying;
          return (
            <li
              key={`${note.title}-${index}`}
              id={`track-note-${index + 1}`}
              aria-current={current ? 'true' : undefined}
              className={`grid grid-cols-[2.25rem_minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)] gap-4 sm:gap-6 border-b border-light-blue/25 px-3 sm:px-4 py-6 scroll-mt-8 transition-colors duration-200 ${playing ? 'bg-teal/15 ring-2 ring-inset ring-teal rounded-lg' : ''}`}
            >
              <span
                aria-hidden="true"
                className="font-festive text-3xl sm:text-5xl leading-none text-teal"
              >
                {String(note.trackIndex + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                <h3 className="font-body font-bold text-xl sm:text-2xl leading-snug text-cream">
                  {note.title}
                </h3>
                {playing && <p className="mt-2 text-sm font-bold text-light-blue">Now playing</p>}
                {note.artist && (
                  <p className="mt-2 text-base sm:text-lg leading-relaxed text-light-blue">
                    {note.artist}
                  </p>
                )}
                {coverage && track && !track.spotifyUri && (
                  <p className="mt-2 text-sm text-light-blue">Not on Spotify</p>
                )}
                {track?.musicSrc && (
                  <button
                    type="button"
                    onClick={() => player.play(note.trackIndex)}
                    aria-label={`${playing ? 'Pause' : 'Play'} ${note.title}`}
                    aria-pressed={playing}
                    className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded border border-light-blue/40 px-3 py-2 text-sm text-light-blue hover:bg-light-blue/10"
                  >
                    <span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span>
                    {playing ? 'Pause' : current ? 'Resume track' : 'Play track'}
                  </button>
                )}
                <ReactMarkdown
                  className="mt-4 prose sm:prose-lg max-w-none break-words"
                  escapeHtml={false}
                  source={note.content}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
