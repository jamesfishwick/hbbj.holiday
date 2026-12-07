import PropTypes from 'prop-types';
import { Circle, Dots } from '../MemphisShape/MemphisShape';

export function PlaylistDisplay({ tracks = [] }) {
  if (!tracks || !Array.isArray(tracks) || tracks.length === 0) {
    return null;
  }

  return (
    // The card language the rest of the site uses, as in Bio: translucent teal
    // over the dark page with a teal edge. A light card sat on the dark page as
    // a foreign rectangle. Nothing here carries a `dark:` variant, because no
    // code ever sets the dark class, so those never applied.
    <div className="relative overflow-hidden rounded-lg border-3 border-teal bg-teal bg-opacity-10 p-4 sm:p-6 my-8">
      <Circle className="absolute -top-5 -right-5 w-20 h-20 text-light-blue opacity-20" />
      <Dots className="absolute bottom-2 left-2 w-12 h-12 text-accent opacity-25" dotSize={6} />

      <div className="relative flex items-end justify-between mb-5 border-b-3 border-teal pb-3">
        <div className="flex items-center gap-3">
          {/* Music note icon */}
          <svg
            className="w-7 h-7 text-accent"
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
          {/* Boogaloo ships with the site and nothing used it until now. */}
          <h3 className="font-festive text-4xl leading-none text-light-blue">Tracklist</h3>
        </div>

        <div className="font-festive text-xl leading-none tabular-nums text-accent">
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
        className="relative divide-y divide-light-blue/15"
      >
        {tracks.map((track, index) => (
          <li
            key={`${track.name}-${track.singer || track.artist}-${index}`}
            className="group grid grid-cols-[2.75rem_1fr] gap-x-3 py-3 px-1 rounded
                       hover:bg-light-blue/10 transition-colors"
          >
            {/* The list conveys position, so the numeral is decoration. */}
            <span
              aria-hidden="true"
              className="self-start font-festive text-3xl leading-none text-accent
                         group-hover:text-light-blue transition-colors"
            >
              {String(index + 1).padStart(2, '0')}
            </span>

            <div className="min-w-0">
              <h4 className="font-display font-bold leading-snug text-cream">{track.name}</h4>
              <div className="flex items-baseline justify-between gap-3">
                {/* No truncation: an artist name is the point of the row. */}
                <p className="min-w-0 text-xs font-semibold uppercase tracking-wider text-light-blue">
                  {track.singer}
                </p>
                {track.duration ? (
                  <time
                    dateTime={toIsoDuration(track.duration)}
                    className="shrink-0 font-festive text-lg leading-none tabular-nums text-light-blue"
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
