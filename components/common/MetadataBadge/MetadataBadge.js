import PropTypes from 'prop-types';

/**
 * Outlined label for interesting metadata. It stays subordinate to the cover
 * beside it: a hairline teal border and no fill, so the art carries the card.
 * There are no hover styles, since pointer-events-none means no badge can ever
 * receive a hover.
 */
export default function MetadataBadge({ children, className = '' }) {
  return (
    <span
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
