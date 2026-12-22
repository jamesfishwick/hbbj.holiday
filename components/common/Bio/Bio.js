import { getSiteMetaData } from '@utils/helpers';
import clsx from 'clsx';
import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { Circle, Dots, Image, Squiggle } from '..';

export function Bio({ className }) {
  const { author } = getSiteMetaData();
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        setGeneration((value) => value + 1);
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  const palettes = ['text-light-blue', 'text-yellow-300', 'text-pink-400', 'text-teal'];
  const color = (offset) => palettes[(generation + offset) % palettes.length];

  return (
    <div
      className={clsx(
        `relative flex flex-col items-start sm:flex-row sm:items-center p-6 rounded-lg bg-teal bg-opacity-10 border-3 border-teal overflow-hidden hover:bg-opacity-15 transition-all duration-normal`,
        className
      )}
    >
      <Circle
        className={`absolute -top-4 -right-4 ${generation % 2 ? 'w-20 h-20' : 'w-16 h-16'} ${color(0)} opacity-55 transition-all duration-1000`}
      />
      <Dots
        className={`absolute bottom-2 left-2 ${generation % 3 ? 'w-12 h-12' : 'w-16 h-16'} ${color(1)} opacity-65 transition-all duration-1000`}
        dotSize={generation % 2 ? 9 : 7}
      />
      <Squiggle
        className={`absolute top-1/2 right-8 ${color(2)} opacity-60 transition-all duration-1000`}
        width={generation % 2 ? 96 : 72}
        strokeWidth={generation % 2 ? 4 : 3}
      />

      <Image
        className="flex-shrink-0 mb-4 sm:mb-0 sm:mr-4 rounded-full w-16 h-16 object-cover hover:scale-110 transition-transform duration-normal relative z-10 border-3 border-light-blue"
        src={require('../../../content/assets/profile.png')}
        alt={author.name}
        sizes="64px"
      />

      <div className="text-base leading-7 relative z-10">
        <h2 className="text-light-blue font-bold text-xl">{author.summary}</h2>
        <p className="text-cream">
          Compiled by <b className="font-bold text-light-blue">{author.name}</b>
        </p>
        <p className="mt-2">
          <a
            href="https://www.instagram.com/sirlordselector/"
            className="text-light-blue hover:text-cream transition-colors duration-fast inline-flex items-center gap-1 min-h-[44px] py-2 font-semibold"
          >
            Follow him on Instagram
          </a>
        </p>
      </div>
    </div>
  );
}

Bio.propTypes = {
  className: PropTypes.string,
};
