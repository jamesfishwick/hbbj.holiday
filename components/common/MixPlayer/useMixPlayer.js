import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Playback state for a mix, backed by a real <audio> element that wavesurfer
// draws onto. The element is ours rather than wavesurfer's own WebAudio backend
// so the browser still provides OS media-session controls, lock-screen transport
// and background audio.

// Tailwind cannot reach into a canvas, so wavesurfer takes the palette as values.
// These are the `light-blue` and `teal` tokens from tailwind.config.js.
const WAVE_COLOR = '#B2DCF4';
const PROGRESS_COLOR = '#29AFBB';

export function useMixPlayer(
  tracks,
  { waveColor = WAVE_COLOR, progressColor = PROGRESS_COLOR } = {}
) {
  const containerRef = useRef(null);
  const audioRef = useRef(null);
  const waveRef = useRef(null);

  const [currentIndex, setCurrentIndex] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);

  // Rows with no audio file are rendered but not playable, so every skip has to
  // step over them rather than land on a dead track.
  const playableIndexes = useMemo(
    () => tracks.map((track, index) => (track.musicSrc ? index : -1)).filter((i) => i !== -1),
    [tracks]
  );

  useEffect(() => {
    let wave = null;
    let disposed = false;

    // wavesurfer touches the DOM on construction, so this cannot run during SSR
    // and the import stays inside the effect.
    import('wavesurfer.js').then(({ default: WaveSurfer }) => {
      // StrictMode invokes this effect twice; the first cleanup runs before the
      // dynamic import resolves, so bail rather than attach to a dead container.
      if (disposed || !containerRef.current || !audioRef.current) return;

      wave = WaveSurfer.create({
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
      waveRef.current = wave;

      wave.on('play', () => setIsPlaying(true));
      wave.on('pause', () => setIsPlaying(false));
      wave.on('timeupdate', (time) => setCurrentTime(time));
      wave.on('ready', (seconds) => {
        setDuration(seconds);
        setIsReady(true);
      });
      wave.on('error', (err) => {
        // A load superseded by a newer one rejects by design; it is not a fault.
        if (err?.name !== 'AbortError') setError(String(err?.message || err));
      });
      wave.on('finish', () => setIsPlaying(false));
    });

    return () => {
      disposed = true;
      waveRef.current = null;
      if (wave) wave.destroy();
    };
  }, [waveColor, progressColor]);

  // Load whichever track is selected. Peaks ship with the page, so the waveform
  // draws before any audio is fetched.
  useEffect(() => {
    const wave = waveRef.current;
    if (!wave || currentIndex === null) return;

    const track = tracks[currentIndex];
    if (!track?.musicSrc) return;

    setIsReady(false);
    setCurrentTime(0);
    setDuration(track.duration ?? 0);

    const peaks = Array.isArray(track.peaks) && track.peaks.length > 0 ? [track.peaks] : undefined;
    wave.load(track.musicSrc, peaks, track.duration ?? undefined).catch((err) => {
      if (err?.name !== 'AbortError') setError(String(err?.message || err));
    });
  }, [currentIndex, tracks]);

  const play = useCallback(
    (index) => {
      setError(null);
      if (index === currentIndex) {
        waveRef.current?.playPause();
        return;
      }
      setCurrentIndex(index);
      // The track has to finish loading before it can play, and 'ready' is the
      // only point at which the new source is seekable.
      const wave = waveRef.current;
      if (wave) wave.once('ready', () => wave.play());
    },
    [currentIndex]
  );

  const toggle = useCallback(() => {
    if (currentIndex === null) {
      if (playableIndexes.length > 0) play(playableIndexes[0]);
      return;
    }
    waveRef.current?.playPause();
  }, [currentIndex, play, playableIndexes]);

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

  const seekBy = useCallback((seconds) => {
    const wave = waveRef.current;
    if (!wave) return;
    const total = wave.getDuration();
    if (!total) return;
    wave.seekTo(Math.min(1, Math.max(0, (wave.getCurrentTime() + seconds) / total)));
  }, []);

  // Advance on track end, so a mix plays through.
  useEffect(() => {
    const wave = waveRef.current;
    if (!wave) return;
    const onFinish = () => next();
    wave.on('finish', onFinish);
    return () => wave.un('finish', onFinish);
  }, [next]);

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
    hasPlayable: playableIndexes.length > 0,
    play,
    toggle,
    next,
    previous,
    seekBy,
  };
}

export default useMixPlayer;
