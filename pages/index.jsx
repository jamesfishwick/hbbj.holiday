import { Bio, Image, Layout, MetadataBadge, SEO } from '@components/common';
import { extractMetadata } from '@utils/extractMetadata';
import { getSortedMixes } from '@utils/mixes';
import Link from 'next/link';

// Fallback for the SEO year range when no mix carries a numeric title.
const FIRST_MIX_YEAR = 2006;

export default function Home({ mixes, yearRange, yearSpan }) {
  return (
    <Layout>
      <SEO
        title={`Best Christmas Music Playlists ${yearRange} | Curated Holiday Songs`}
        description={`Stream the ultimate collection of Christmas music playlists from ${yearSpan}. Discover handpicked holiday hits, classic carols, indie Christmas songs, and hidden festive gems. Curated annually by Sir Lord Selector for the perfect seasonal soundtrack.`}
      />
      <Bio className="my-14" />
      {/* The hand-made covers are the content of this page, and a frame around
          each one flattens them into identical widgets. Each cover butts against
          the field unframed, at its own ratio, and the year beneath carries the
          edition, which is all a reader needs before the art. */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
        {mixes.map(({ frontmatter: { title, description, genres }, slug, content }, index) => {
          return (
            <article key={slug} className="relative" aria-labelledby={`mix-title-${slug}`}>
              <Link
                href={`/mix/${slug}`}
                className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {/* The slot stops growing with the viewport once .page-container
                    caps, so the hint ends in a fixed width rather than a vw. */}
                <div className="relative overflow-hidden">
                  <Image
                    alt={`Happy Birthday Baby Jesus ${title} Christmas Music Playlist - Curated Holiday Songs`}
                    src={require(`../content/assets/${title}.jpg`)}
                    className="w-full h-auto transition-transform duration-300 group-hover:scale-105"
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

                <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-cream text-opacity-80">
                  {description}
                </p>
              </Link>
            </article>
          );
        })}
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
