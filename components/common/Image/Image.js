import NextImage from 'next/image';
import PropTypes from 'prop-types';

/**
 * Thin wrapper over `next/image`.
 *
 * This replaced a hand-rolled <picture> built on next-optimized-images, where
 * webp conversion, the blur placeholder and the srcset each came from a separate
 * webpack loader. next/image does all three from one static import, so callers
 * now pass a single `src` instead of the old src/webpSrc/previewSrc trio.
 */
export function Image({ alt, src, className, sizes, priority = false }) {
  // A `require()`d asset arrives as an ES module namespace under some configs
  // and as the bare object under others.
  const image = src?.default ?? src;

  if (!image?.src) {
    return null;
  }

  return (
    <NextImage
      src={image}
      alt={alt}
      className={className}
      sizes={sizes}
      priority={priority}
      // Width and height come from the static import, which is what stops the
      // card reflowing when the image arrives.
      placeholder={image.blurDataURL ? 'blur' : 'empty'}
    />
  );
}

Image.propTypes = {
  alt: PropTypes.string.isRequired,
  src: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
  className: PropTypes.string,
  sizes: PropTypes.string,
  priority: PropTypes.bool,
};

export default Image;
