import { Bio, Image, Layout, MetadataBadge, SEO, SuperSelection } from '@components/common';
import { extractMetadata } from '@utils/extractMetadata';
import { getSiteMetaData } from '@utils/helpers';
import { getSortedMixes } from '@utils/mixes';
import Link from 'next/link';

// Fallback for the SEO year range when no mix carries a numeric title.
const FIRST_MIX_YEAR = 2006;

export default function Home({ mixes, yearRange, yearSpan }) {
  const { superSelection } = getSiteMetaData();
  return (
    <Layout>
      <SEO
        title={`Best Christmas Music Playlists ${yearRange} | Curated Holiday Songs`}
        description={`Stream the ultimate collection of Christmas music playlists from ${yearSpan}. Discover handpicked holiday hits, classic carols, indie Christmas songs, and hidden festive gems. Curated annually by Sir Lord Selector for the perfect seasonal soundtrack.`}
      />
      <div>
        <div>
          <Bio className="mt-14" />
          <SuperSelection
            className="my-14"
            title={superSelection.title}
            playlistId={superSelection.spotifyPlaylistId}
          />
          {/* The hand-made covers are the content of this page. Each sits in a
          square slot that fills its grid column, and the whole cover is
          letterboxed inside it so no year's art is cropped. The year beneath carries the
          edition. */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
            {mixes.map(({ frontmatter: { title, description, genres }, slug, content }, index) => {
              return (
                <article key={slug} className="relative" aria-labelledby={`mix-title-${slug}`}>
                  <Link
                    href={`/mix/${slug}`}
                    className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {/* The grid sets the tile width (at most the viewport below md,
                    a fixed column width above), so the slot has no max width of
                    its own; sizes mirrors those column widths. */}
                    <div className="relative overflow-hidden aspect-square w-full bg-neutral-900">
                      <Image
                        alt={`Happy Birthday Baby Jesus ${title} Christmas Music Playlist - Curated Holiday Songs`}
                        src={require(`../content/assets/${title}.jpg`)}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                        sizes="(max-width: 767px) 100vw, (max-width: 1023px) 352px, (max-width: 1279px) 480px, 400px"
                        priority={index === 0}
                      />
                    </div>

                    <h3
                      id={`mix-title-${slug}`}
                      className="mt-3 font-festive text-5xl leading-none text-light-blue transition-colors group-hover:text-accent"
                    >
                      {title}
                    </h3>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {extractMetadata(description, content, genres).map((badge) => (
                        <MetadataBadge key={badge}>{badge}</MetadataBadge>
                      ))}
                    </div>

                    <p className="mt-3 line-clamp-2 group-hover:line-clamp-none group-focus-visible:line-clamp-none [@media(hover:none)]:line-clamp-none text-sm leading-relaxed text-cream text-opacity-80">
                      {description}
                    </p>
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </Layout>
  );
}

export async function getStaticProps() {
  const mixes = await getSortedMixes();

  // Derived from the mix titles so the SEO copy tracks new years without an edit.
  // Depends on every mix being titled with its year, and a non-numeric title is
  // skipped. Math.min of an empty list is Infinity, which would otherwise
  // stringify straight into the page title.
  const years = mixes.map((mix) => Number(mix.frontmatter.title)).filter(Number.isFinite);
  const oldest = years.length ? Math.min(...years) : FIRST_MIX_YEAR;
  const newest = years.length ? Math.max(...years) : FIRST_MIX_YEAR;
  const yearRange = oldest === newest ? `${oldest}` : `${oldest}-${newest}`;
  const yearSpan = oldest === newest ? `${oldest}` : `${oldest} to ${newest}`;

  return {
    props: {
      mixes,
      yearRange,
      yearSpan,
    },
  };
}
