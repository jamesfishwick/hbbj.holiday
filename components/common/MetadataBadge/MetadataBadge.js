import PropTypes from 'prop-types';

/**
 * Outlined label for interesting metadata. It stays subordinate to the cover
 * beside it: a hairline teal border and no fill, so the art carries the card.
 * There are no hover styles, since pointer-events-none means no badge can ever
 * receive a hover.
 */
export default function MetadataBadge({ children, className = '' }) {
  // Stable per label so server rendering and hydration agree.
  const label =
    typeof children === 'string' || typeof children === 'number' ? String(children) : '';
  const seed = Array.from(label).reduce(
    (hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0,
    7
  );
  const tilt = [-4, -2, 3, -3, 2, 4, -1][seed % 7];

  return (
    <span
      style={{ transform: `rotate(${tilt}deg)` }}
      className={`
        inline-block
        px-2 py-0.5
        text-light-blue
        border border-teal
        rounded-lg
        font-bold text-xs
        cursor-default
        pointer-events-none
        ${className}
      `}
    >
      {children}
    </span>
  );
}

MetadataBadge.propTypes = {
  children: PropTypes.node.isRequired,
  className: PropTypes.string,
};
