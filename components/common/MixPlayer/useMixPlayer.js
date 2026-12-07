import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Playback state for a mix, backed by a real <audio> element that wavesurfer
// draws onto. The element is ours rather than wavesurfer's own WebAudio backend
// so the browser still provides OS media-session controls, lock-screen transport
// and background audio.

// Tailwind cannot reach into a canvas, so wavesurfer takes the palette as values.
// These are the `light-blue` and `teal` tokens from tailwind.config.js.
const WAVE_COLOR = '#B2DCF4';
const PROGRESS_COLOR = '#29AFBB';

const MEDIA_SESSION_ACTIONS = ['play', 'pause', 'previoustrack', 'nexttrack'];

// A superseded load rejects by design, so only a different name is a fault.
function isAbort(err) {
  return err?.name === 'AbortError';
}

export function useMixPlayer(
  tracks,
  { waveColor = WAVE_COLOR, progressColor = PROGRESS_COLOR } = {}
) {
  const containerRef = useRef(null);
  const audioRef = useRef(null);

  // Whether the next 'ready' should start playback. A ref rather than state
  // because the persistent 'ready' handler must read the value current at the
  // moment it fires, and an explicit pause in between has to win.
  const intendToPlayRef = useRef(false);

  // The engine lives in state, not a ref: the load effect and the transport both
  // have to re-run once the dynamic import resolves, and a ref assignment
  // renders nothing.
  const [wave, setWave] = useState(null);

  const [currentIndex, setCurrentIndex] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);

  // A failed call leaves the transport claiming it is playing unless the state
  // is walked back here, so every playback promise lands in one place.
  const reportFailure = useCallback((err) => {
    if (isAbort(err)) return;
    setError(String(err?.message || err));
    setIsPlaying(false);
    setIsReady(false);
  }, []);

  // play(), pause() and playPause() all return promises that reject on iOS when
  // the call sits outside a user gesture, so none of them may be fire-and-forget.
  const settle = useCallback(
    (result) => {
      if (result && typeof result.catch === 'function') result.catch(reportFailure);
    },
    [reportFailure]
  );

  // Rows with no audio file are rendered but not playable, so every skip has to
  // step over them rather than land on a dead track.
  const playableIndexes = useMemo(
    () => tracks.map((track, index) => (track.musicSrc ? index : -1)).filter((i) => i !== -1),
    [tracks]
  );

  useEffect(() => {
    let instance = null;
    let disposed = false;

    // wavesurfer touches the DOM on construction, so this cannot run during SSR
    // and the import stays inside the effect.
    import('wavesurfer.js').then(({ default: WaveSurfer }) => {
      // StrictMode invokes this effect twice; the first cleanup runs before the
      // dynamic import resolves, so bail rather than attach to a dead container.
      if (disposed || !containerRef.current || !audioRef.current) return;

      instance = WaveSurfer.create({
        container: containerRef.current,
        media: audioRef.current,
        height: 52,
        barWidth: 4,
        barGap: 3,
        barRadius: 4,
        cursorWidth: 3,
        normalize: true,
        waveColor,
        progressColor,
        cursorColor: progressColor,
      });

      instance.on('play', () => setIsPlaying(true));
      instance.on('pause', () => {
        // An explicit pause outranks a load that has not finished yet.
        intendToPlayRef.current = false;
        setIsPlaying(false);
      });
      instance.on('timeupdate', (time) => setCurrentTime(time));
      instance.on('ready', (seconds) => {
        setDuration(seconds);
        setIsReady(true);
        // One listener for the lifetime of the instance. Registering a fresh
        // once('ready') per play() leaked a closure for every superseded load.
        if (intendToPlayRef.current) {
          intendToPlayRef.current = false;
          settle(instance.play());
        }
      });
      instance.on('error', reportFailure);
      instance.on('finish', () => setIsPlaying(false));

      setWave(instance);
    });

    return () => {
      disposed = true;
      setWave(null);
      if (instance) instance.destroy();
    };
  }, [waveColor, progressColor, reportFailure, settle]);

  // Load whichever track is selected. Peaks ship with the page, so the waveform
  // draws before any audio is fetched.
  useEffect(() => {
    if (!wave || currentIndex === null) return;

    const track = tracks[currentIndex];
    if (!track?.musicSrc) return;

    setIsReady(false);
    setCurrentTime(0);
    setDuration(track.duration ?? 0);

    const peaks = Array.isArray(track.peaks) && track.peaks.length > 0 ? [track.peaks] : undefined;
    wave.load(track.musicSrc, peaks, track.duration ?? undefined).catch(reportFailure);
  }, [wave, currentIndex, tracks, reportFailure]);

  const play = useCallback(
    (index) => {
      setError(null);
      if (index === currentIndex) {
        settle(wave?.playPause());
        return;
      }
      // Consumed by the persistent 'ready' handler once the new source loads.
      intendToPlayRef.current = true;
      setCurrentIndex(index);
    },
    [currentIndex, wave, settle]
  );

  const toggle = useCallback(() => {
    if (currentIndex === null) {
      if (playableIndexes.length > 0) play(playableIndexes[0]);
      return;
    }
    settle(wave?.playPause());
  }, [currentIndex, play, playableIndexes, wave, settle]);

  const step = useCallback(
    (delta) => {
      if (playableIndexes.length === 0) return;
      const position = playableIndexes.indexOf(currentIndex);
      if (position === -1) {
        play(playableIndexes[0]);
        return;
      }
      const next = (position + delta + playableIndexes.length) % playableIndexes.length;
      play(playableIndexes[next]);
    },
    [currentIndex, play, playableIndexes]
  );

  const next = useCallback(() => step(1), [step]);
  const previous = useCallback(() => step(-1), [step]);

  // Both seeks move currentTime themselves instead of waiting for a timeupdate.
  // While paused the media element does not reliably emit one, so the slider is a
  // controlled input whose value would lag the audio: measured in Chrome, one
  // arrow press moved the audio to 2.0s while the slider still read 1, and a
  // second press then recomputed from the stale value and went nowhere.
  const seekTo = useCallback(
    (seconds) => {
      if (!wave) return;
      const total = wave.getDuration();
      if (!total) return;
      const clamped = Math.min(total, Math.max(0, seconds));
      wave.seekTo(clamped / total);
      setCurrentTime(clamped);
    },
    [wave]
  );

  const seekBy = useCallback(
    (seconds) => {
      if (!wave) return;
      seekTo(wave.getCurrentTime() + seconds);
    },
    [wave, seekTo]
  );

  // Absolute seek, which the canvas could only ever offer to a mouse. The slider
  // in MixPlayer drives this.
  const seekToSeconds = seekTo;

  // Advance on track end, so a mix plays through.
  useEffect(() => {
    if (!wave) return;
    const onFinish = () => next();
    wave.on('finish', onFinish);
    return () => wave.un('finish', onFinish);
  }, [wave, next]);

  // OS media session, so the lock screen names the track rather than the tab.
  useEffect(() => {
    if (currentIndex === null || typeof navigator === 'undefined') return;
    if ('mediaSession' in navigator === false) return;

    const track = tracks[currentIndex];
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: track.name,
        artist: track.singer,
        artwork: track.cover ? [{ src: track.cover, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    } catch {
      // Older implementations throw on construction; metadata is optional.
    }

    const handlers = [
      ['play', toggle],
      ['pause', toggle],
      ['previoustrack', previous],
      ['nexttrack', next],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // An unsupported action throws rather than no-oping.
      }
    }

    // Metadata and action handlers are document-global and outlive this
    // component, so without this the lock screen keeps driving a destroyed
    // player after a client-side navigation.
    return () => {
      try {
        navigator.mediaSession.metadata = null;
      } catch {
        // Same older implementations; clearing is best-effort.
      }
      for (const action of MEDIA_SESSION_ACTIONS) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // An unsupported action throws rather than no-oping.
        }
      }
    };
  }, [currentIndex, tracks, toggle, next, previous]);

  return {
    containerRef,
    audioRef,
    currentIndex,
    isPlaying,
    currentTime,
    duration,
    isReady,
    error,
    // Gated on the engine as well as the data: the transport rendered enabled
    // before any instance existed, so Play did nothing and reported nothing.
    hasPlayable: wave !== null && playableIndexes.length > 0,
    play,
    toggle,
    next,
    previous,
    seekBy,
    seekToSeconds,
  };
}

export default useMixPlayer;
