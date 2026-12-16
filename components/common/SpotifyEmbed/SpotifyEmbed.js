import PropTypes from 'prop-types';

// Spotify serves its player from this path; the id is the only part that varies.
const EMBED_BASE = 'https://open.spotify.com/embed/playlist';

export function SpotifyEmbed({ playlistId, title, height = 420, compact = false }) {
  if (!playlistId) return null;

  return (
    <section
      className={
        compact
          ? 'mt-4 mb-0'
          : 'my-8 rounded-lg border-3 border-teal border-opacity-25 bg-white dark:bg-dark-blue p-4 shadow-lg'
      }
      aria-label="Spotify player"
    >
      <iframe
        // An embedded frame needs an accessible name. The three hand-pasted
        // iframes this replaces had none, so a screen reader announced them
        // only as "iframe".
        title={title}
        src={`${EMBED_BASE}/${playlistId}?utm_source=generator`}
        width="100%"
        height={height}
        style={{ borderRadius: '12px' }}
        frameBorder="0"
        loading="lazy"
        // No autoplay and no clipboard-write: neither is needed to play a
        // playlist on request, and autoplay is what let the embed start over the
        // top of the site's own player.
        allow="encrypted-media; fullscreen; picture-in-picture"
      />
    </section>
  );
}

SpotifyEmbed.propTypes = {
  playlistId: PropTypes.string,
  title: PropTypes.string.isRequired,
  height: PropTypes.number,
  compact: PropTypes.bool,
};

export default SpotifyEmbed;
