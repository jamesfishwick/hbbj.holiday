import { Bio, Image, Layout, MetadataBadge, SEO } from '@components/common';
import { extractMetadata } from '@utils/extractMetadata';
import { getSortedMixes } from '@utils/mixes';
import Link from 'next/link';

// Seeded random number generator for deterministic randomness.
// Keeps server and client renders identical, which matters because these
// decorations are generated rather than authored.
function seededRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

// Five anchors spread across the card's text area. Fixed positions rather than
// sampled ones: a handful of large shapes reads as Memphis decoration, where a
// scattering of small ones reads as noise over the text.
const DECORATION_ANCHORS = [
  { x: 14, y: 24 },
  { x: 84, y: 18 },
  { x: 52, y: 54 },
  { x: 20, y: 80 },
  { x: 86, y: 76 },
];

const DECORATION_COLORS = ['#B2DCF4', '#29AFBB'];

// Fallback for the SEO year range when no mix carries a numeric title.
const FIRST_MIX_YEAR = 2006;

const BLOB_PATHS = {
  1: 'M60,10 C80,10 110,25 110,50 C110,75 95,100 60,100 C25,100 10,80 10,50 C10,25 35,10 60,10 Z',
  2: 'M70,15 C90,20 100,40 95,65 C90,90 65,105 40,95 C15,85 5,60 15,35 C25,10 50,10 70,15 Z',
  3: 'M50,20 C75,15 95,35 100,60 C105,85 85,105 60,105 C35,105 10,90 10,60 C10,30 25,25 50,20 Z',
};

// One shape per anchor, cycling the five Memphis forms so each card shows a mix.
function renderDecoration(anchor, i, index) {
  const seed = index * 29 + i * 37;
  const key = `shape-${index}-${i}`;

  // Jitter the anchor so cards don't line up with each other.
  const x = Math.round((anchor.x + (seededRandom(seed) - 0.5) * 10) * 100) / 100;
  const y = Math.round((anchor.y + (seededRandom(seed * 3) - 0.5) * 10) * 100) / 100;
  const size = 8 + Math.round(seededRandom(seed * 7) * 8); // 8-16 units in a 0-100 viewBox
  const opacity = [0.12, 0.16, 0.2][Math.floor(seededRandom(seed * 11) * 3)];
  const color = DECORATION_COLORS[Math.floor(seededRandom(seed * 13) * DECORATION_COLORS.length)];
  const filled = seededRandom(seed * 17) > 0.5;
  const rotation = Math.floor(seededRandom(seed * 19) * 360);

  switch (i % 5) {
    case 0: {
      const r = size / 2;
      return filled ? (
        <circle key={key} cx={x} cy={y} r={r} fill={color} opacity={opacity * 0.7} />
      ) : (
        <circle
          key={key}
          cx={x}
          cy={y}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="0.8"
          opacity={opacity}
        />
      );
    }
    case 1: {
      const half = size / 2;
      const points = `${x},${y - half} ${x + half},${y + half} ${x - half},${y + half}`;
      return filled ? (
        <polygon
          key={key}
          points={points}
          fill={color}
          opacity={opacity * 0.8}
          transform={`rotate(${rotation} ${x} ${y})`}
        />
      ) : (
        <polygon
          key={key}
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="0.8"
          opacity={opacity}
          transform={`rotate(${rotation} ${x} ${y})`}
        />
      );
    }
    case 2: {
      const variant = Math.floor(seededRandom(seed * 23) * 3) + 1;
      const scale = Math.round((size / 110) * 1000) / 1000;
      return (
        <path
          key={key}
          d={BLOB_PATHS[variant]}
          fill={color}
          opacity={opacity * 0.5}
          transform={`translate(${x - 60 * scale} ${y - 60 * scale}) scale(${scale})`}
        />
      );
    }
    case 3: {
      const w = size * 1.4;
      const h = 1.6;
      return (
        <path
          key={key}
          d={`M ${x} ${y} Q ${x + w / 4} ${y - h} ${x + w / 2} ${y} T ${x + w} ${y}`}
          stroke={color}
          strokeWidth="0.7"
          fill="none"
          opacity={opacity}
          strokeLinecap="round"
        />
      );
    }
    default: {
      const dot = Math.max(1, size / 7);
      return (
        <g key={key} opacity={opacity}>
          <circle cx={x} cy={y} r={dot / 2} fill={color} opacity="0.8" />
          <circle cx={x + dot * 2} cy={y + dot} r={dot / 2} fill={color} opacity="0.6" />
          <circle cx={x + dot} cy={y + dot * 2.4} r={dot / 2} fill={color} opacity="0.7" />
        </g>
      );
    }
  }
}

function getCardDecorations(index) {
  return (
    <svg
      className="absolute inset-0 pointer-events-none -z-10"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      style={{ width: '100%', height: '100%' }}
      aria-hidden="true"
    >
      {DECORATION_ANCHORS.map((anchor, i) => renderDecoration(anchor, i, index))}
    </svg>
  );
}

// Get card variant based on index
function getCardVariant(index) {
  const borderStyles = [
    'border-light-blue border-opacity-20',
    'border-teal border-opacity-30',
    'border-light-blue border-opacity-25',
  ];

  const badgeRotations = [-1.5, 2, -2.5];

  return {
    decorations: getCardDecorations(index),
    badgeRotation: badgeRotations[index % badgeRotations.length],
    borderStyle: borderStyles[index % borderStyles.length],
  };
}

export default function Home({ mixes, yearRange, yearSpan }) {
  return (
    <Layout>
      <SEO
        title={`Best Christmas Music Playlists ${yearRange} | Curated Holiday Songs`}
        description={`Stream the ultimate collection of Christmas music playlists from ${yearSpan}. Discover handpicked holiday hits, classic carols, indie Christmas songs, and hidden festive gems. Curated annually by Sir Lord Selector for the perfect seasonal soundtrack.`}
      />
      <Bio className="my-14" />
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-8">
        {mixes.map(({ frontmatter: { title, description }, slug, content }, index) => {
          const cardVariant = getCardVariant(index);

          return (
            <article
              key={slug}
              className={`relative flex flex-col rounded-lg border ${cardVariant.borderStyle} hover:border-opacity-40 hover:bg-dark-blue hover:bg-opacity-30 shadow-md hover:shadow-xl transform hover:scale-102 transition-all duration-normal focus-within:ring-2 focus-within:ring-accent overflow-hidden`}
              aria-labelledby={`mix-title-${slug}`}
            >
              <Link href={`/mix/${slug}`} className="block focus:outline-none group">
                <div className="relative aspect-square overflow-hidden">
                  <Image
                    alt={`Happy Birthday Baby Jesus ${title} Christmas Music Playlist - Curated Holiday Songs`}
                    src={require(`../content/assets/${title}.jpg`)}
                    className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-110"
                    sizes="(max-width: 1024px) 100vw, (max-width: 1280px) 50vw, 33vw"
                    priority={index < 3}
                  />
                  <div className="absolute top-4 right-4">
                    <MetadataBadge shape="rounded" rotation={cardVariant.badgeRotation}>
                      {title}
                    </MetadataBadge>
                  </div>
                </div>
                <div className="relative p-6 overflow-hidden">
                  {/* Memphis decorations distributed across text area */}
                  {cardVariant.decorations}

                  <h3
                    id={`mix-title-${slug}`}
                    className="text-4xl font-bold font-display text-light-blue mb-3 relative z-10"
                  >
                    {title}
                  </h3>

                  {/* Metadata badges */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    {extractMetadata(description, content).map((badge, badgeIndex) => {
                      // Deterministic rotation based on badge index
                      const rotations = [-1.5, 2, -2.5, 1.5];
                      const badgeRotation = rotations[badgeIndex % rotations.length];

                      return (
                        <MetadataBadge key={badge} shape="rounded" rotation={badgeRotation}>
                          {badge}
                        </MetadataBadge>
                      );
                    })}
                  </div>

                  {/* Description */}
                  <p className="text-lg text-cream text-opacity-90 leading-relaxed inline-block">
                    {description}
                  </p>
                </div>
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
