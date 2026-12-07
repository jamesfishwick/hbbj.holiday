import PropTypes from 'prop-types';

export function PlaylistDisplay({ tracks = [] }) {
  if (!tracks || !Array.isArray(tracks) || tracks.length === 0) {
    return null;
  }

  return (
    <div className="bg-white dark:bg-dark-blue rounded-lg shadow-lg p-4 sm:p-6 my-8">
      <div className="flex items-center justify-between mb-4 border-b border-gray-200 dark:border-gray-700 pb-4">
        <div className="flex items-center gap-3">
          {/* Music note icon */}
          <svg
            className="w-6 h-6 text-accent-strong dark:text-light-blue"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            role="img"
            aria-label="Music note icon"
          >
            <title>Music note icon</title>
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
          <h3 className="text-2xl font-bold tracking-tight text-dark-blue dark:text-cream">
            Tracklist
          </h3>
        </div>

        <div className="text-sm tabular-nums text-gray-600 dark:text-gray-400">
          {tracks.length} tracks
        </div>
      </div>

      {/*
        A real list, so assistive tech gets position and count for free and the
        numerals can be hidden from it. Safari drops list semantics once
        list-style is none, which is why the role is written out.
      */}
      <ol
        // biome-ignore lint/a11y/noRedundantRoles: preflight sets list-style none, which makes Safari drop list semantics
        role="list"
        className="divide-y divide-gray-100 dark:divide-white/10"
      >
        {tracks.map((track, index) => (
          <li
            key={`${track.name}-${track.singer || track.artist}-${index}`}
            className="group grid grid-cols-[2.25rem_1fr] gap-x-3 py-2.5 px-1 rounded
                       hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
          >
            {/* The list conveys position, so the numeral is decoration. */}
            <span
              aria-hidden="true"
              className="self-start pt-0.5 text-right font-bold tabular-nums text-accent-strong
                         dark:text-light-blue group-hover:text-dark-blue
                         dark:group-hover:text-cream transition-colors"
            >
              {String(index + 1).padStart(2, '0')}
            </span>

            <div className="min-w-0">
              <h4 className="font-medium leading-snug text-dark-blue dark:text-cream">
                {track.name}
              </h4>
              <div className="flex items-baseline justify-between gap-3">
                {/* No truncation: an artist name is the point of the row. */}
                <p className="min-w-0 text-sm text-gray-600 dark:text-gray-400">{track.singer}</p>
                {track.duration ? (
                  <time
                    dateTime={toIsoDuration(track.duration)}
                    className="shrink-0 text-sm tabular-nums text-gray-600 dark:text-gray-400"
                  >
                    {formatDuration(track.duration)}
                  </time>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

PlaylistDisplay.propTypes = {
  tracks: PropTypes.arrayOf(
    PropTypes.shape({
      name: PropTypes.string.isRequired,
      singer: PropTypes.string,
      artist: PropTypes.string,
      duration: PropTypes.number,
    })
  ),
};

const formatDuration = (seconds) => {
  if (!seconds) return '--:--';
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`;
};

// The machine-readable half of the rendered duration, per the HTML time element's
// duration syntax.
const toIsoDuration = (seconds) => `PT${Math.floor(seconds / 60)}M${seconds % 60}S`;

export default PlaylistDisplay;
