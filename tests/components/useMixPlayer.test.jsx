import useMixPlayer from '@components/common/MixPlayer/useMixPlayer';
import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';

// A stand-in for the real engine. wavesurfer renders a canvas into a shadow root
// and jsdom implements neither canvas nor HTMLMediaElement.play, so these tests
// assert on the hook's state machine and on the calls it makes, never on pixels.
function makeFakeWave() {
  const listeners = new Map();
  const wave = {
    listeners,
    destroyed: 0,
    loads: [],
    plays: 0,
    pauseToggles: 0,
    on: jest.fn((event, fn) => {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
    }),
    un: jest.fn((event, fn) => {
      const all = listeners.get(event) || [];
      const at = all.indexOf(fn);
      if (at !== -1) all.splice(at, 1);
    }),
    load: jest.fn((url, peaks, duration) => {
      wave.loads.push({ url, peaks, duration });
      return Promise.resolve();
    }),
    play: jest.fn(() => {
      wave.plays += 1;
      return Promise.resolve();
    }),
    playPause: jest.fn(() => {
      wave.pauseToggles += 1;
      return Promise.resolve();
    }),
    getDuration: jest.fn(() => 100),
    getCurrentTime: jest.fn(() => 10),
    seekTo: jest.fn(),
    destroy: jest.fn(() => {
      wave.destroyed += 1;
    }),
  };
  wave.emit = (event, ...args) => {
    for (const fn of [...(listeners.get(event) || [])]) fn(...args);
  };
  return wave;
}

const created = [];
jest.mock('wavesurfer.js', () => ({
  __esModule: true,
  default: {
    create: jest.fn((options) => {
      const wave = global.__makeFakeWave(options);
      return wave;
    }),
  },
}));

const TRACKS = [
  {
    name: 'One',
    singer: 'A',
    musicSrc: '/2009/01.mp3',
    duration: 10,
    peaks: [1, 2, 3],
    cover: '/c.jpg',
  },
  { name: 'Two', singer: 'B', musicSrc: '', duration: 0, peaks: [] },
  { name: 'Three', singer: 'C', musicSrc: '/2009/03.mp3', duration: 30, peaks: [4, 5] },
];

beforeEach(() => {
  created.length = 0;
  global.__makeFakeWave = (options) => {
    const wave = makeFakeWave();
    wave.options = options;
    created.push(wave);
    return wave;
  };
});

afterEach(() => {
  delete global.__makeFakeWave;
  delete navigator.mediaSession;
});

// Attach a container and an audio element, which the hook refuses to run without.
async function mountHook({ strict = false, tracks = TRACKS } = {}) {
  const container = document.createElement('div');
  const audio = document.createElement('audio');
  document.body.append(container, audio);
  const result = renderHook(
    () => useMixPlayer(tracks),
    strict ? { wrapper: StrictMode } : undefined
  );
  // The refs are assigned by the consuming component in production; do it here
  // before the dynamic import resolves, which is the real ordering.
  result.result.current.containerRef.current = container;
  result.result.current.audioRef.current = audio;
  // Drain the dynamic import inside act, so the setWave it triggers is not an
  // unwrapped update. Without this every case logs an act warning, and a real
  // ordering fault would be indistinguishable from the noise.
  await act(async () => {});
  return result;
}

describe('useMixPlayer engine lifecycle', () => {
  it('loads the track tapped before the engine finished importing', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));

    // Tap while no instance is attached yet.
    act(() => {
      view.result.current.play(0);
    });
    expect(view.result.current.currentIndex).toBe(0);

    await waitFor(() => expect(created[0].loads.length).toBe(1));
    expect(created[0].loads[0].url).toBe('/2009/01.mp3');
    // Peaks ship with the page, so load() must receive them rather than decode.
    expect(created[0].loads[0].peaks).toEqual([[1, 2, 3]]);
  });

  it('starts playback on ready, and only once per selection', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const wave = created[0];

    act(() => view.result.current.play(0));
    await waitFor(() => expect(wave.loads.length).toBe(1));

    act(() => wave.emit('ready', 10));
    expect(wave.plays).toBe(1);

    // A second ready on the same selection must not replay.
    act(() => wave.emit('ready', 10));
    expect(wave.plays).toBe(1);
  });

  it('lets an explicit pause outrank a load still in flight', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const wave = created[0];

    act(() => view.result.current.play(0));
    await waitFor(() => expect(wave.loads.length).toBe(1));

    // User pauses while the new source is still loading.
    act(() => wave.emit('pause'));
    expect(view.result.current.isPlaying).toBe(false);

    act(() => wave.emit('ready', 10));
    expect(wave.plays).toBe(0);
  });

  it('registers one ready listener no matter how many selections happen', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const wave = created[0];

    act(() => view.result.current.play(0));
    act(() => view.result.current.play(2));
    act(() => view.result.current.play(0));

    expect(wave.listeners.get('ready')).toHaveLength(1);
  });

  it('destroys the instance on unmount', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    view.unmount();
    expect(created[0].destroyed).toBe(1);
  });

  it('survives StrictMode double invocation without attaching twice', async () => {
    const view = await mountHook({ strict: true });
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    // Whatever StrictMode created, every instance but the live one is destroyed.
    const live = created.filter((w) => w.destroyed === 0);
    expect(live).toHaveLength(1);
    view.unmount();
    expect(created.every((w) => w.destroyed === 1)).toBe(true);
  });
});

describe('useMixPlayer transport', () => {
  it('reports nothing playable until the engine exists', () => {
    // Deliberately does NOT drain the dynamic import: this asserts the state a
    // visitor sees during the import window, which is when the transport used
    // to render enabled over a player that did not exist yet.
    const container = document.createElement('div');
    const audio = document.createElement('audio');
    document.body.append(container, audio);
    const view = renderHook(() => useMixPlayer(TRACKS));
    view.result.current.containerRef.current = container;
    view.result.current.audioRef.current = audio;

    expect(created).toHaveLength(0);
    expect(view.result.current.hasPlayable).toBe(false);
  });

  it('reports playable once the engine exists', async () => {
    const view = await mountHook();
    await waitFor(() => expect(view.result.current.hasPlayable).toBe(true));
  });

  it('skips rows with no musicSrc', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));

    act(() => view.result.current.play(0));
    act(() => view.result.current.next());
    // Index 1 has an empty musicSrc, so next() lands on 2.
    expect(view.result.current.currentIndex).toBe(2);

    act(() => view.result.current.previous());
    expect(view.result.current.currentIndex).toBe(0);
  });

  it('does not play on mount', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    expect(created[0].plays).toBe(0);
    expect(created[0].loads).toHaveLength(0);
    expect(view.result.current.isPlaying).toBe(false);
  });
});

describe('useMixPlayer failure handling', () => {
  it('clears the playing state when the engine errors', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const wave = created[0];

    act(() => view.result.current.play(0));
    act(() => wave.emit('ready', 10));
    act(() => wave.emit('play'));
    expect(view.result.current.isPlaying).toBe(true);

    act(() => wave.emit('error', new Error('decode failed')));
    expect(view.result.current.error).toContain('decode failed');
    // The transport must stop claiming it is playing.
    expect(view.result.current.isPlaying).toBe(false);
    expect(view.result.current.isReady).toBe(false);
  });

  it('treats an aborted load as routine', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const abort = new Error('superseded');
    abort.name = 'AbortError';
    act(() => created[0].emit('error', abort));
    expect(view.result.current.error).toBeNull();
  });

  it('surfaces a rejected play() instead of dropping it', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const wave = created[0];
    const refusal = new Error('NotAllowedError: gesture required');
    refusal.name = 'NotAllowedError';
    wave.play.mockImplementation(() => Promise.reject(refusal));

    act(() => view.result.current.play(0));
    await waitFor(() => expect(wave.loads.length).toBe(1));
    act(() => wave.emit('ready', 10));

    await waitFor(() => expect(view.result.current.error).toContain('gesture required'));
    expect(view.result.current.isPlaying).toBe(false);
  });
});

describe('useMixPlayer media session', () => {
  it('clears metadata and every action handler on unmount', async () => {
    const setActionHandler = jest.fn();
    navigator.mediaSession = { metadata: null, setActionHandler };
    window.MediaMetadata = function MediaMetadata(init) {
      Object.assign(this, init);
    };

    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    act(() => view.result.current.play(0));

    await waitFor(() => expect(navigator.mediaSession.metadata).not.toBeNull());
    expect(navigator.mediaSession.metadata.title).toBe('One');

    view.unmount();

    expect(navigator.mediaSession.metadata).toBeNull();
    const cleared = setActionHandler.mock.calls.filter(([, fn]) => fn === null).map(([a]) => a);
    expect(cleared.sort()).toEqual(['nexttrack', 'pause', 'play', 'previoustrack']);
  });

  it('does not throw when mediaSession is absent', async () => {
    const view = await mountHook();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    expect(() => act(() => view.result.current.play(0))).not.toThrow();
    expect(() => view.unmount()).not.toThrow();
  });
});
