import clsx from 'clsx';
import PropTypes from 'prop-types';

/**
 * Semantic heading component with consistent styling and accessibility
 *
 * @param {Object} props
 * @param {'h1'|'h2'|'h3'|'h4'|'h5'|'h6'} props.level - Semantic heading level (required)
 * @param {'display'|'section'|'subsection'|'card'} props.variant - Visual style variant
 * @param {string} props.className - Additional classes
 * @param {React.ReactNode} props.children - Heading content
 */
export function Heading({ level = 'h2', variant = 'section', className, children, ...props }) {
  const Tag = level;

  // No weight utilities: Boogaloo ships a single 400 face, so any heavier
  // weight is browser-synthesised and smears the strokes.
  const baseStyles = 'font-festive';

  const variantStyles = {
    display: 'text-5xl sm:text-6xl text-light-blue mb-6',
    section: 'text-4xl text-light-blue mb-4',
    subsection: 'text-2xl text-cream mb-3',
    card: 'text-xl text-light-blue mb-2',
  };

  return (
    <Tag className={clsx(baseStyles, variantStyles[variant], className)} {...props}>
      {children}
    </Tag>
  );
}

Heading.propTypes = {
  level: PropTypes.oneOf(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
  variant: PropTypes.oneOf(['display', 'section', 'subsection', 'card']),
  className: PropTypes.string,
  children: PropTypes.node.isRequired,
};

Heading.defaultProps = {
  level: 'h2',
  variant: 'section',
  className: '',
};

export default Heading;
