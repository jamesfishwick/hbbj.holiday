import NextImage from 'next/image';
import PropTypes from 'prop-types';

/**
 * Thin wrapper over `next/image`.
 *
 * Takes a single static image import. Its intrinsic width and height come from
 * that object, which is what keeps the card from reflowing when the image
 * arrives. Resizing happens in the loader configured in next.config.js.
 */
export function Image({ alt, src, className, sizes, priority = false }) {
  // A `require()`d asset arrives as an ES module namespace when webpack emits
  // ES module syntax for it, and as the bare object when it does not.
  const image = src?.default ?? src;

  if (!image?.src) {
    // next/image needs intrinsic dimensions, and only a static import object
    // carries them. Returning nothing here is an invisible hole in the page,
    // so fail at build time where every call site is resolved.
    throw new Error(
      `Image: expected a static image import for alt="${alt}", received ${typeof image}.`
    );
  }

  return (
    <NextImage
      src={image}
      alt={alt}
      className={className}
      sizes={sizes}
      priority={priority}
      // A blur placeholder is inline base64 in the document, so it only earns
      // its bytes above the fold. Passing 'blur' without a blurDataURL throws.
      placeholder={priority && image.blurDataURL ? 'blur' : 'empty'}
    />
  );
}

Image.propTypes = {
  alt: PropTypes.string.isRequired,
  // A static import object, bare or as an ES module namespace. A string is not
  // accepted: it carries no intrinsic dimensions for next/image to size from.
  src: PropTypes.oneOfType([
    PropTypes.shape({ src: PropTypes.string.isRequired }),
    PropTypes.shape({ default: PropTypes.shape({ src: PropTypes.string.isRequired }).isRequired }),
  ]).isRequired,
  className: PropTypes.string,
  sizes: PropTypes.string,
  priority: PropTypes.bool,
};

export default Image;
