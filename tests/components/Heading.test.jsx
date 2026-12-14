import { render, screen } from '@testing-library/react';
import { Heading } from '../../components/common/Heading/Heading';

// An undefined font-* utility in JSX emits no CSS and trips no tool, so the
// display face is pinned here rather than trusted to the class string. Boogaloo
// ships a single weight, so no variant may ask for a heavier one either.
describe('Heading', () => {
  const variants = ['display', 'section', 'subsection', 'card'];

  it.each(variants)('%s variant renders in the festive face', (variant) => {
    render(
      <Heading level="h2" variant={variant}>
        Tracklist
      </Heading>
    );
    const heading = screen.getByRole('heading', { name: 'Tracklist' });
    expect(heading.className).toMatch(/\bfont-festive\b/);
    expect(heading.className).not.toMatch(/\bfont-display\b/);
    expect(heading.className).not.toMatch(/\bfont-(bold|semibold|medium|black)\b/);
  });

  it('renders the semantic level it is given', () => {
    render(
      <Heading level="h3" variant="card">
        2015
      </Heading>
    );
    expect(screen.getByRole('heading', { level: 3, name: '2015' })).toBeInTheDocument();
  });
});
