import PropTypes from 'prop-types';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

const BUTTON_CLASS =
  'flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border-3 ' +
  'border-teal border-opacity-30 bg-teal bg-opacity-5 text-teal hover:text-light-blue ' +
  'hover:bg-opacity-10 hover:scale-105 transition-all duration-normal ' +
  'disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed';

function PrevIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
      <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
      <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
      <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
    </svg>
  );
}

// Playback state is owned by the page via useMixPlayer, because the tracklist
// needs the same instance to mark its active row and to drive click-to-play.
export function MixPlayer({ tracks, player }) {
  const { currentIndex, isPlaying, currentTime, duration, error, hasPlayable, audioRef } = player;
  const current = currentIndex === null ? null : tracks[currentIndex];

  // Arrow keys seek and k toggles, bound to the player rather than the document
  // so they do not steal the space bar from page scrolling or from the search box.
  function onKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      player.seekBy(-5);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      player.seekBy(5);
    } else if (event.key === 'k') {
      event.preventDefault();
      player.toggle();
    }
  }

  return (
    <>
      {/* Reserves the bar's height in flow, because the bar itself is fixed and
          would otherwise cover the last rows of the tracklist. */}
      <div aria-hidden="true" className="h-32" />

      {/* Fixed rather than sticky: the article clips its Memphis decorations with
          overflow-hidden, which makes it the scroll container for a sticky child
          and stops the bar ever pinning to the viewport. */}
      <section
        className="mix-player fixed inset-x-0 bottom-0 z-30 border-t-4 border-teal bg-dark-blue text-cream shadow-lg"
        aria-label="Mix player"
        onKeyDown={onKeyDown}
      >
        <div className="page-container mx-auto px-4 py-3">
          {/* preload="metadata" rather than "auto": the waveform comes from committed
              peak data, so nothing needs the audio until someone presses play. */}
          <audio ref={audioRef} preload="metadata">
            <track kind="captions" />
          </audio>

          <div className="flex items-center gap-3">
            <button
              type="button"
              className={BUTTON_CLASS}
              onClick={player.previous}
              disabled={!hasPlayable}
              aria-label="Previous track"
            >
              <PrevIcon />
            </button>
            <button
              type="button"
              className={BUTTON_CLASS}
              onClick={player.toggle}
              disabled={!hasPlayable}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button
              type="button"
              className={BUTTON_CLASS}
              onClick={player.next}
              disabled={!hasPlayable}
              aria-label="Next track"
            >
              <NextIcon />
            </button>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-cream">
                {current ? current.name : 'Select a track'}
              </p>
              <p className="truncate text-xs text-light-blue">
                {current ? current.singer : `${tracks.length} tracks`}
              </p>
            </div>

            <p className="font-mono text-xs text-cream whitespace-nowrap">
              {formatTime(currentTime)} / {formatTime(duration)}
            </p>
          </div>

          {/* The waveform is the seek control: wavesurfer turns a click into a seek. */}
          <div ref={player.containerRef} className="mt-2 cursor-pointer" />

          {error ? (
            <output className="mt-2 block text-xs text-danger">
              That track could not be played. {error}
            </output>
          ) : null}
        </div>
      </section>
    </>
  );
}

MixPlayer.propTypes = {
  tracks: PropTypes.arrayOf(
    PropTypes.shape({
      name: PropTypes.string,
      singer: PropTypes.string,
      musicSrc: PropTypes.string,
      cover: PropTypes.string,
      duration: PropTypes.number,
      peaks: PropTypes.arrayOf(PropTypes.number),
    })
  ),
  player: PropTypes.shape({
    currentIndex: PropTypes.number,
    isPlaying: PropTypes.bool,
    currentTime: PropTypes.number,
    duration: PropTypes.number,
    error: PropTypes.string,
    hasPlayable: PropTypes.bool,
    audioRef: PropTypes.object,
    containerRef: PropTypes.object,
    toggle: PropTypes.func,
    next: PropTypes.func,
    previous: PropTypes.func,
    seekBy: PropTypes.func,
  }).isRequired,
};

export default MixPlayer;
