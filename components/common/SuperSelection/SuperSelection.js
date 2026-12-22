import PropTypes from 'prop-types';
import { SpotifyEmbed } from '../SpotifyEmbed';

// Splits a trailing parenthetical off the title so it can be kept on one line.
// A narrow screen otherwise breaks "(2006-2026)" at its hyphen.
function splitTrailingParen(title) {
  const m = /^(.*?)\s*(\([^()]*\))$/.exec(title);
  return m ? [m[1], m[2]] : [title, null];
}

export function SuperSelection({ title, playlistId, className }) {
  if (!playlistId) return null;
  const [name, range] = splitTrailingParen(title);

  return (
    <section
      aria-labelledby="super-selection-title"
      className={`rounded-lg border-3 border-yellow-300 bg-yellow-300 bg-opacity-5 p-4 sm:p-6 ${className ?? ''}`}
    >
      <h2
        id="super-selection-title"
        className="font-festive text-4xl sm:text-5xl leading-none text-yellow-300"
      >
        {name}
        {range && (
          <>
            {' '}
            <span className="whitespace-nowrap">{range}</span>
          </>
        )}
      </h2>
      <p className="mt-3 text-cream text-opacity-80">
        Every song from every mix that Spotify carries, oldest first, in one long playlist.{' '}
        <a
          href={`https://open.spotify.com/playlist/${playlistId}`}
          className="inline-flex min-h-[44px] items-center font-semibold text-light-blue transition-colors duration-fast hover:text-cream"
        >
          Open in Spotify
        </a>
      </p>
      <SpotifyEmbed compact height={352} playlistId={playlistId} title={`${title} on Spotify`} />
    </section>
  );
}

SuperSelection.propTypes = {
  title: PropTypes.string.isRequired,
  playlistId: PropTypes.string,
  className: PropTypes.string,
};

export default SuperSelection;
