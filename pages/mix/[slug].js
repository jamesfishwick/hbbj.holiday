import {
  Bio,
  Circle,
  Dots,
  Image,
  Layout,
  MetadataBadge,
  MixPlayer,
  PlaylistDisplay,
  SEO,
  SpotifyEmbed,
  Squiggle,
  Triangle,
  useMixPlayer,
} from '@components/common';
import LinerNotes from '@components/common/LinerNotes/LinerNotes';
import { extractMetadata } from '@utils/extractMetadata';
import { extractLinerNotes } from '@utils/linerNotes';
import { getPostBySlug, getPostsSlugs } from '@utils/mixes';
import { mixDescription, mixTitle } from '@utils/seo';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown/with-html';

// Import Search component dynamically to avoid SSR issues
const Search = dynamic(() => import('@components/common/Search/Search'), {
  ssr: false,
});

export default function Post({ post, frontmatter, nextPost, previousPost }) {
  // Ensure title is always a string for calculations
  const titleString = String(frontmatter.title);

  // The player owns playback and the tracklist drives it, so both read one
  // instance rather than keeping separate copies of the current track.
  const player = useMixPlayer(post.playlist);
  // Above lg the notes and cover sit beside the tracklist. A year with no
  // tracklist has nothing to put in the second column, so it stays single.
  const twoUp = Array.isArray(post.playlist) && post.playlist.length > 0;

  const linerNotes = extractLinerNotes(post.content, post.playlist);

  return (
    <Layout>
      <SEO
        title={mixTitle(titleString)}
        description={mixDescription({
          year: titleString,
          description: frontmatter.description || post.excerpt,
          playlist: post.playlist,
        })}
        imageAlt={`Happy Birthday Baby Jesus ${titleString} cover art`}
        article={true}
        publishedDate={frontmatter.date}
        modifiedDate={frontmatter.date}
        slug={post.slug}
        image={`/${titleString}/${titleString}.jpg`}
        playlist={post.playlist}
      />

      <article className={linerNotes ? 'relative mb-8 mx-auto max-w-4xl' : 'relative mb-8'}>
        <header className="relative mb-8 z-10">
          <h1 className="mb-4 text-4xl leading-tight font-festive text-light-blue wavy-underline">
            {frontmatter.title}
          </h1>

          <div className="flex flex-wrap gap-2 mb-4">
            {extractMetadata(frontmatter.description, post.content, frontmatter.genres).map(
              (badge) => (
                <MetadataBadge key={badge}>{badge}</MetadataBadge>
              )
            )}
          </div>
        </header>

        {/* Search component for quick navigation to other mixes */}
        <div className="relative mb-8">
          <Circle className="absolute -top-2 -left-2 w-8 h-8 text-teal opacity-30" filled={true} />
          <Triangle
            className="absolute -bottom-2 -right-2 w-10 h-10 text-accent opacity-20"
            rotation={45}
            filled={false}
          />
          <Search />
        </div>

        {linerNotes && (
          <ReactMarkdown
            className="mb-8 prose lg:prose-lg max-w-4xl"
            escapeHtml={false}
            source={linerNotes.introduction}
          />
        )}
        <div
          className={
            linerNotes
              ? 'max-w-4xl mx-auto'
              : twoUp
                ? 'lg:grid lg:grid-cols-2 lg:gap-10 lg:items-start'
                : ''
          }
        >
          {!linerNotes && (
            <section aria-label={`${titleString} mix introduction`}>
              <ReactMarkdown
                className="mb-4 prose lg:prose-lg"
                escapeHtml={false}
                source={post.content}
                renderers={{ image: () => null }}
              />
            </section>
          )}
          {twoUp && (
            <div className="relative">
              {linerNotes && player.hasPlayable && (
                <button
                  type="button"
                  onClick={player.toggle}
                  className="my-4 min-h-[44px] rounded border border-light-blue px-4 py-2 text-light-blue"
                >
                  {player.isPlaying ? 'Pause mix' : 'Play mix'}
                </button>
              )}
              <Squiggle
                className="absolute -top-4 right-4 text-light-blue opacity-15"
                width={100}
                strokeWidth={3}
              />
              <Dots
                className="absolute -bottom-2 left-4 w-10 h-10 text-accent opacity-25"
                dotSize={5}
              />
              {/* Both players are offered where a year has both, which is the
                point of this page. They are cross-origin with no postMessage
                channel, so neither can pause the other, and mounting both open
                would have played two mixes over each other the moment a playlist
                id landed on one of the years that have audio. So a year with
                audio gets the embed collapsed, and the iframe asks for no
                autoplay: hearing both at once takes opening this and pressing
                play while the mix is already running. A Spotify-only year has
                nothing to collide with and renders the embed directly. */}
              {post.players.spotify &&
                (post.players.native ? (
                  <details className="mt-6 rounded border-3 border-teal border-opacity-25 p-4">
                    <summary className="cursor-pointer py-2 min-h-[44px] font-bold text-cream">
                      {`Listen on Spotify instead${
                        post.spotifyCoverage
                          ? ` (${post.spotifyCoverage.matched} of ${post.spotifyCoverage.total} tracks)`
                          : ''
                      }`}
                    </summary>
                    <div className="mt-4">
                      <SpotifyEmbed
                        compact={Boolean(linerNotes)}
                        height={420}
                        playlistId={frontmatter.spotifyPlaylistId}
                        title={`Happy Birthday Baby Jesus ${titleString} on Spotify`}
                      />
                    </div>
                  </details>
                ) : (
                  <SpotifyEmbed
                    compact={Boolean(linerNotes)}
                    height={420}
                    playlistId={frontmatter.spotifyPlaylistId}
                    title={`Happy Birthday Baby Jesus ${titleString} on Spotify`}
                  />
                ))}
              {!linerNotes && (
                <PlaylistDisplay
                  tracks={post.playlist}
                  currentIndex={player.currentIndex}
                  isPlaying={player.isPlaying}
                  onSelectTrack={player.hasPlayable ? player.play : undefined}
                  coverage={post.players.spotify ? post.spotifyCoverage : null}
                />
              )}
            </div>
          )}
        </div>
        {linerNotes && (
          <>
            <LinerNotes
              notes={linerNotes.entries}
              tracks={post.playlist}
              player={player}
              coverage={post.players.spotify ? post.spotifyCoverage : null}
            />
            {linerNotes.unresolved.length > 0 && (
              <section className="mx-auto max-w-4xl">
                <h2 className="text-2xl text-light-blue">Additional notes</h2>
                {linerNotes.unresolved.map((note) => (
                  <ReactMarkdown
                    key={note.title}
                    className="prose lg:prose-lg"
                    source={`### ${note.title}\n\n${note.content}`}
                  />
                ))}
              </section>
            )}
            {linerNotes.outro && (
              <ReactMarkdown
                className="mx-auto prose lg:prose-lg"
                escapeHtml={false}
                source={linerNotes.outro}
                renderers={{ image: MarkdownImage }}
              />
            )}
          </>
        )}
        {/* The bar is fixed to the viewport, so this position does not affect
            where it draws. It sits after the columns because the height it
            reserves for itself belongs at the end of the content, and inside a
            column that reserved height pushes the tracklist down instead. */}
        {post.players.native && <MixPlayer tracks={post.playlist} player={player} />}
        <hr className="mt-4" />
        <footer>
          <Bio className="mt-8 mb-16" />
        </footer>
      </article>

      <nav className="flex flex-wrap justify-between mb-10 gap-4">
        {previousPost ? (
          <div className="relative group">
            <Circle
              className="absolute -top-2 -left-2 w-8 h-8 text-light-blue opacity-0 group-hover:opacity-30 transition-opacity duration-200"
              filled={true}
            />
            <Link
              href={`/mix/${previousPost.slug}`}
              className="relative inline-flex items-center min-h-[44px] px-4 py-3 text-lg font-bold text-teal hover:text-light-blue border-3 border-teal border-opacity-30 hover:border-opacity-50 rounded-lg bg-teal bg-opacity-5 hover:bg-opacity-10 transition-all duration-200 hover:scale-105 z-10"
            >
              {previousPost.frontmatter.title}
            </Link>
          </div>
        ) : (
          <div />
        )}
        {nextPost ? (
          <div className="relative group">
            <Triangle
              className="absolute -bottom-2 -right-2 w-10 h-10 text-accent opacity-0 group-hover:opacity-20 transition-opacity duration-200"
              rotation={30}
              filled={false}
            />
            <Link
              href={`/mix/${nextPost.slug}`}
              className="relative inline-flex items-center min-h-[44px] px-4 py-3 text-lg font-bold text-teal hover:text-light-blue border-3 border-teal border-opacity-30 hover:border-opacity-50 rounded-lg bg-teal bg-opacity-5 hover:bg-opacity-10 transition-all duration-200 hover:scale-105 z-10"
            >
              {nextPost.frontmatter.title}
            </Link>
          </div>
        ) : (
          <div />
        )}
      </nav>
    </Layout>
  );
}

export async function getStaticPaths() {
  const paths = getPostsSlugs();

  return {
    paths,
    fallback: false,
  };
}

export async function getStaticProps({ params: { slug } }) {
  const postData = await getPostBySlug(slug);

  if (!postData.previousPost) {
    postData.previousPost = null;
  }

  if (!postData.nextPost) {
    postData.nextPost = null;
  }

  return { props: postData };
}

export const MarkdownImage = ({ alt, src }) => (
  <Image
    alt={alt}
    src={require(`../../content/assets/${src}`)}
    className="w-full h-auto"
    sizes="(max-width: 768px) 100vw, 736px"
  />
);
