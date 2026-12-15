import PropTypes from 'prop-types';
import { useEffect } from 'react';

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
  const position = `${formatTime(currentTime)} of ${formatTime(duration)}`;

  // Arrow keys seek and k toggles, bound to the player rather than the document
  // so they do not steal the space bar from page scrolling or from the search box.
  function onKeyDown(event) {
    // The seek slider handles its own arrow keys, and handling them here as well
    // would move the playhead twice per press.
    if (event.target instanceof HTMLInputElement) return;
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

  // The bar is fixed, so it would cover whatever sits at the end of the page. A
  // spacer inside the article cannot help, because the Bio, the prev/next nav
  // and the footer all come after it. Reserving the height on body instead puts
  // it at the true end of the document. The bar has one height now that the
  // error region is always rendered, so this is a single measured value: 4px
  // top border, 24px of py-3, a 44px button row, 8px, the 52px waveform, 8px,
  // and a 16px message line (see .has-player-bar).
  useEffect(() => {
    document.body.classList.add('has-player-bar');
    return () => document.body.classList.remove('has-player-bar');
  }, []);

  return (
    <>
      {/* Fixed rather than sticky: a sticky bar pins only within its parent's
          box and only while no ancestor clips overflow, so it would stop
          following the viewport as soon as the article scrolled past or grew a
          clipping wrapper. Fixed positions against the viewport regardless of
          the DOM around it. */}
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

          {/* The canvas draws the waveform and nothing else now: wavesurfer
              renders it into a shadow root that contributes nothing focusable
              and nothing role-bearing, so on its own it offered absolute seek to
              a mouse only. The range input covers it at identical size and takes
              every pointer and key event, carrying the name, the role and the
              value. The canvas is hidden from the accessibility tree so the one
              control is not announced twice. */}
          {/* focus-within draws the ring on this wrapper, because the input
              itself is transparent and an opacity-0 element cannot show a focus
              ring of its own. Without this the only absolute-seek control had no
              visible focus at all. */}
          <div className="relative mt-2 rounded focus-within:ring-3 focus-within:ring-light-blue focus-within:ring-offset-2 focus-within:ring-offset-dark-blue">
            <div ref={player.containerRef} aria-hidden="true" className="cursor-pointer" />
            <input
              type="range"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              min={0}
              max={Math.max(1, Math.floor(duration))}
              step={1}
              value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration)))}
              onChange={(event) => player.seekToSeconds(Number(event.target.value))}
              disabled={!hasPlayable || duration === 0}
              aria-label="Seek"
              aria-valuetext={position}
            />
          </div>

          {/* Rendered unconditionally, with only its text conditional. A live
              region inserted into the DOM together with its content is announced
              unreliably or not at all across NVDA, JAWS and VoiceOver, which made
              the one message explaining why nothing is playing the least likely
              to be heard. Always being present also fixes the bar's height, so
              the spacer above has one height to reserve. */}
          <output className="mt-2 block min-h-[1rem] text-xs text-danger">
            {error ? `That track could not be played. ${error}` : ''}
          </output>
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
