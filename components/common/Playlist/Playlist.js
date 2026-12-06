import PropTypes from 'prop-types';

const formatDuration = (seconds) => {
  if (!seconds) return '--:--';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const ROW_BASE = 'group flex items-center gap-4 p-3 rounded-md transition-colors';

function PlayingIndicator({ isPlaying }) {
  return (
    <svg
      className="w-4 h-4 text-teal dark:text-light-blue"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      {isPlaying ? <path d="M6 5h4v14H6zm8 0h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
    </svg>
  );
}

PlayingIndicator.propTypes = { isPlaying: PropTypes.bool };

export function PlaylistDisplay({
  tracks = [],
  currentIndex = null,
  isPlaying = false,
  onSelectTrack,
  coverage = null,
}) {
  if (!tracks || !Array.isArray(tracks) || tracks.length === 0) {
    return null;
  }

  // Rows only become controls when a handler is supplied, so a tracklist rendered
  // without a player keeps its original non-interactive markup.
  const interactive = typeof onSelectTrack === 'function';

  return (
    <div className="bg-white dark:bg-dark-blue rounded-lg shadow-lg p-6 my-8">
      {/* Playlist Header */}
      <div className="flex items-center justify-between mb-6 border-b border-gray-200 dark:border-gray-700 pb-4">
        <div className="flex items-center gap-3">
          {/* Music note icon */}
          <svg
            className="w-6 h-6 text-teal dark:text-light-blue"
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
          <h3 className="text-2xl font-bold text-dark-blue dark:text-cream">Tracklist</h3>
        </div>

        {/* Total duration if available */}
        {tracks.length > 0 && (
          <div className="text-sm text-gray-500 dark:text-gray-400">
            {tracks.length} tracks
            {/* Only worth saying when some are missing; "27 of 27" is noise. */}
            {coverage && coverage.matched < coverage.total ? (
              <span className="text-teal dark:text-light-blue">
                {' '}
                &middot; {coverage.matched} on Spotify
              </span>
            ) : null}
          </div>
        )}
      </div>

      {/* Track List */}
      <div className="space-y-0">
        {tracks.map((track, index) => {
          const isCurrent = currentIndex === index;
          const playable = Boolean(track.musicSrc);
          const striping =
            index % 2 === 0
              ? 'bg-white dark:bg-dark-blue'
              : 'bg-gray-50 dark:bg-gray-900 bg-opacity-50';
          const rule =
            (index + 1) % 5 === 0 && index !== tracks.length - 1
              ? 'mb-2 pb-1 border-b-2 border-gray-200 dark:border-gray-700'
              : '';
          const hover = 'hover:bg-gray-50 dark:hover:bg-gray-800';
          const active = isCurrent ? 'ring-2 ring-teal ring-inset' : '';
          const key = `${track.name}-${track.singer || track.artist}-${index}`;

          const body = (
            <>
              {/* Track Number */}
              <span className="w-8 flex justify-end font-mono text-sm text-teal dark:text-light-blue">
                {interactive && isCurrent ? (
                  <PlayingIndicator isPlaying={isPlaying} />
                ) : (
                  String(index + 1).padStart(2, '0')
                )}
              </span>

              {/* Track Info */}
              <div className="flex-grow">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex-grow">
                    <h4 className="font-medium text-dark-blue dark:text-cream">{track.name}</h4>
                    <p className="text-sm text-gray-600 dark:text-gray-400">{track.singer}</p>
                  </div>
                </div>
              </div>

              {coverage && !track.spotifyUri ? (
                <span
                  className="text-xs text-gray-400 dark:text-gray-500 hidden sm:block"
                  title="Not on Spotify"
                >
                  not on Spotify
                </span>
              ) : null}

              {/* Duration if available */}
              {track.duration && (
                <span className="text-sm text-gray-500 dark:text-gray-400 hidden sm:block">
                  {formatDuration(track.duration)}
                </span>
              )}
            </>
          );

          if (!interactive) {
            return (
              <div key={key} className={`${ROW_BASE} ${hover} ${striping} ${rule}`}>
                {body}
              </div>
            );
          }

          // A real button rather than a div with a click handler, so Enter and
          // Space activation and focus order come from the platform.
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectTrack(index)}
              disabled={!playable}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={`Play ${track.name} by ${track.singer}`}
              className={`${ROW_BASE} ${hover} ${striping} ${rule} ${active} w-full text-left min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {body}
            </button>
          );
        })}
      </div>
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
      musicSrc: PropTypes.string,
      spotifyUri: PropTypes.string,
    })
  ),
  currentIndex: PropTypes.number,
  isPlaying: PropTypes.bool,
  onSelectTrack: PropTypes.func,
  coverage: PropTypes.shape({
    matched: PropTypes.number,
    total: PropTypes.number,
  }),
};

export default PlaylistDisplay;
