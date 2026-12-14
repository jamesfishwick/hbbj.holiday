import PropTypes from 'prop-types';
import { Circle, Dots } from '../MemphisShape/MemphisShape';

// One split feeding both renderings, so the text and the machine-readable value
// cannot drift apart, which is the whole point of the time element. The guard
// lives here so neither caller can be written without it.
const splitDuration = (seconds) => {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return null;
  const whole = Math.floor(seconds);
  return { minutes: Math.floor(whole / 60), seconds: whole % 60 };
};

const formatDuration = (seconds) => {
  const parts = splitDuration(seconds);
  if (!parts) return '--:--';
  return `${parts.minutes}:${String(parts.seconds).padStart(2, '0')}`;
};

// The machine-readable half of the rendered duration, per the HTML time element's
// duration syntax.
const toIsoDuration = (seconds) => {
  const parts = splitDuration(seconds);
  if (!parts) return undefined;
  return `PT${parts.minutes}M${parts.seconds}S`;
};

const ROW_BASE =
  'group grid grid-cols-[2.75rem_1fr] gap-x-3 py-3 px-1 rounded transition-colors text-left';

function PlayingIndicator({ isPlaying }) {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {isPlaying ? <path d="M6 5h4v14H6zm8 0h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
    </svg>
  );
}

PlayingIndicator.propTypes = { isPlaying: PropTypes.bool };

// A time element is valid only with a parseable datetime or parseable content. A
// truthy but unusable duration, -5 or Infinity, yields neither, so the placeholder
// renders as a plain span instead of an invalid time.
function DurationCell({ seconds }) {
  const iso = toIsoDuration(seconds);
  const className = 'font-festive text-lg leading-none tabular-nums text-light-blue';
  const text = formatDuration(seconds);

  return iso ? (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  ) : (
    <span className={className}>{text}</span>
  );
}

DurationCell.propTypes = { seconds: PropTypes.number };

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
    // The card language the rest of the site uses, as in Bio: translucent teal
    // over the dark page with a teal edge. A light card sat on the dark page as
    // a foreign rectangle.
    <div className="relative overflow-hidden rounded-lg border-3 border-teal bg-teal bg-opacity-10 p-4 sm:p-6 my-8">
      <Circle className="absolute -top-5 -right-5 w-20 h-20 text-light-blue opacity-20" />
      <Dots className="absolute bottom-2 left-2 w-12 h-12 text-accent opacity-25" dotSize={6} />

      <div className="relative flex flex-wrap items-end justify-between gap-x-3 gap-y-1 mb-5 border-b-3 border-teal pb-3">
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
          <h3 className="font-festive text-3xl sm:text-4xl leading-none text-light-blue">
            Tracklist
          </h3>
        </div>

        {/* light-blue here, because the brand teal measures about 4.4:1 on this
            card and the size only clears the 24px large-text exemption at an 800px
            viewport, so on a phone it is normal text under the 4.5:1 floor. The
            figure is two digits because the composite rounds: the exact backdrop is
            rgb(32, 56.2, 102.4) and three decimals would claim precision the
            rounding does not support. */}
        <div className="font-festive text-base sm:text-xl leading-none tabular-nums text-light-blue">
          {tracks.length} tracks
          {/* Only worth saying when some are missing; "27 of 27" is noise. */}
          {coverage && coverage.matched < coverage.total ? (
            <span className="text-cream"> &middot; {coverage.matched} on Spotify</span>
          ) : null}
        </div>
      </div>

      {/*
        A real list, so assistive tech gets position and count for free and the
        numerals can be hidden from it. Safari drops list semantics once
        list-style is none, which is why the role is written out.
      */}
      {/* biome-ignore lint/a11y/useSemanticElements: this element already is the ol the rule asks for */}
      <ol
        // biome-ignore lint/a11y/noRedundantRoles: preflight sets list-style none, which makes Safari drop list semantics
        role="list"
        // The divider is the only separation left between rows, so it carries the
        // 3:1 non-text floor even though no criterion binds a decorative rule. /60
        // measures about 3.9:1 at rest and about 3.3:1 over a hovered row, where
        // /50 held the floor only at rest and /15 measured about 1.4:1. Hover
        // composites light-blue over the card, so the resting figure alone does not
        // cover the state a pointer is actually in.
        // pb-12 clears the Dots pinned to the card's bottom-left, so the decoration
        // no longer sits behind the last row's numeral.
        className="relative divide-y divide-light-blue/60 pb-12"
      >
        {tracks.map((track, index) => {
          const isCurrent = currentIndex === index;
          const playable = Boolean(track.musicSrc);
          const key = `${track.name}-${track.singer || track.artist}-${index}`;
          const active = isCurrent ? 'ring-2 ring-teal ring-inset' : '';

          const body = (
            <>
              {/* The list conveys position, so the numeral is decoration. */}
              <span
                aria-hidden="true"
                className="self-start font-festive text-3xl leading-none text-accent
                           group-hover:text-light-blue transition-colors"
              >
                {interactive && isCurrent ? (
                  <PlayingIndicator isPlaying={isPlaying} />
                ) : (
                  String(index + 1).padStart(2, '0')
                )}
              </span>

              <span className="block min-w-0">
                {/* Spans, not h4/p: a button permits phrasing content only, and
                    a heading per row also meant a 30-track page offered 30
                    headings to anyone skimming by heading. */}
                <span className="block font-display font-bold leading-snug text-cream">
                  {track.name}
                </span>
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  {/* No truncation: an artist name is the point of the row. basis-36
                      is what makes the pair on the right wrap below instead of
                      crushing a long name into one word a line. It is a basis and
                      not a min-width, because a 9rem floor cannot shrink: at 320px
                      the grid track is 120px, so the box overran it and the card's
                      own overflow-hidden cut the name with no ellipsis. */}
                  <span className="block min-w-0 basis-36 flex-1 text-xs font-semibold uppercase tracking-wider text-light-blue">
                    {track.singer}
                  </span>

                  {/* ml-auto, because justify-between distributes within each flex
                      line separately: once this pair wraps to its own line it is the
                      sole item there and justify-between puts it at flex-start. */}
                  <span className="flex shrink-0 items-baseline gap-3 ml-auto">
                    {/* Present at every width and in the accessibility tree, because
                        telling a visitor which tracks the streaming version is
                        missing is the whole point of the coverage feature.
                        No element opacity: 0.7 composites the text itself, and over
                        a hovered row that fell under the 4.5:1 floor, which SC 1.4.3
                        grants no hover exemption from. */}
                    {coverage && !track.spotifyUri ? (
                      <span className="text-xs text-light-blue">not on Spotify</span>
                    ) : null}

                    {track.duration ? <DurationCell seconds={track.duration} /> : null}
                  </span>
                </span>
              </span>
            </>
          );

          if (!interactive) {
            return (
              <li key={key} className={`${ROW_BASE} hover:bg-light-blue/10`}>
                {body}
              </li>
            );
          }

          // A real button rather than a div with a click handler, so Enter and
          // Space activation and focus order come from the platform.
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => onSelectTrack(index)}
                disabled={!playable}
                aria-current={isCurrent ? 'true' : undefined}
                // No aria-label: one on a button overrides its descendant content
                // outright, which deleted the coverage marker and the duration from
                // the accessibility tree. The name now computes from the row's text
                // content, with the decorative numeral excluded by aria-hidden, so a
                // screen reader reads the title, artist, coverage marker and duration.
                // aria-pressed carries the state instead, because the label used to
                // say "Play" even when activating the row would pause it.
                aria-pressed={isCurrent ? isPlaying : undefined}
                className={`${ROW_BASE} ${active} w-full min-h-[44px] hover:bg-light-blue/10
                            disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {body}
              </button>
            </li>
          );
        })}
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
