import { render } from '@testing-library/react';
import { MixPlayer } from '../../components/common/MixPlayer/MixPlayer';

const player = {
  currentIndex: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  error: null,
  hasPlayable: true,
  audioRef: { current: null },
  containerRef: { current: null },
  previous: () => {},
  next: () => {},
  toggle: () => {},
  seekBy: () => {},
  seekToSeconds: () => {},
};

// The bar is fixed, so the room it needs has to sit at the end of the document
// rather than inside the article, where the footer would still slide under it.
describe('MixPlayer page clearance', () => {
  it('reserves the bar height on body while mounted and releases it on unmount', () => {
    const { unmount } = render(<MixPlayer tracks={[]} player={player} />);
    expect(document.body.classList.contains('has-player-bar')).toBe(true);
    unmount();
    expect(document.body.classList.contains('has-player-bar')).toBe(false);
  });
});
