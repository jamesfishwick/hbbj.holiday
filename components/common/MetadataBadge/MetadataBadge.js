import PropTypes from 'prop-types';

/**
 * Memphis-style chunky badge for highlighting interesting metadata.
 * The rotation is static: it previously ran as an infinite 1-degree wiggle on
 * every badge, which is imperceptible and kept dozens of animations alive.
 * The hover styles were dropped with it, since pointer-events-none means no
 * badge can ever receive a hover.
 */
export default function MetadataBadge({
  children,
  shape = 'rounded',
  rotation = 0,
  className = '',
}) {
  const shapeClasses = {
    rounded: 'rounded-lg',
    pentagon: 'clip-pentagon',
    pill: 'rounded-full',
  };

  return (
    <span
      className={`
        inline-block
        px-2 py-0.5
        text-light-blue
        border border-teal border-opacity-50
        font-bold text-xs
        cursor-default
        pointer-events-none
        ${shapeClasses[shape] || shapeClasses.rounded}
        ${className}
      `}
      style={{
        transform: `rotate(${rotation}deg)`,
        textDecoration: 'none !important',
      }}
    >
      {children}
    </span>
  );
}

MetadataBadge.propTypes = {
  children: PropTypes.node.isRequired,
  shape: PropTypes.oneOf(['rounded', 'pentagon', 'pill']),
  rotation: PropTypes.number,
  className: PropTypes.string,
};
