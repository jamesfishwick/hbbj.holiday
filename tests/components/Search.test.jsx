import Search from '@components/common/Search/Search';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Mock Next.js router
const mockPush = jest.fn();
jest.mock('next/router', () => ({
  useRouter: jest.fn(() => ({
    push: mockPush,
  })),
}));

// Mock fetch
global.fetch = jest.fn();

const mockSearchData = [
  {
    id: '2024',
    title: '2024',
    description: 'Best Christmas music of 2024',
    contentPreview: 'Merry Christmas everyone!',
    // Five tracks, all matching "Artist", so the three-track cap is reachable.
    // With three or fewer the slice is a no-op and cannot be asserted.
    tracks: [
      { name: 'Jingle Bells', artist: 'Artist One' },
      { name: 'Silent Night', artist: 'Artist Two' },
      { name: 'White Christmas', artist: 'Artist Three' },
      { name: 'Little Drummer Boy', artist: 'Artist Five' },
      { name: 'Blue Christmas', artist: 'Artist Six' },
    ],
  },
  {
    id: '2023',
    title: '2023',
    description: 'Best Christmas music of 2023',
    contentPreview: 'Happy holidays!',
    tracks: [{ name: 'Deck the Halls', artist: 'Artist Four' }],
  },
];

describe('Search Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => mockSearchData,
    });
  });

  test('should render search input', () => {
    render(<Search />);
    expect(screen.getByPlaceholderText(/search mixes and tracks/i)).toBeInTheDocument();
  });

  test('should load search data on mount', async () => {
    render(<Search />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/search-data.json');
    });
  });

  test('should display error when search data fails to load', async () => {
    global.fetch.mockRejectedValue(new Error('Failed to load'));

    render(<Search />);
    const input = screen.getByPlaceholderText(/search mixes and tracks/i);
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getAllByText(/search is currently unavailable/i).length).toBeGreaterThan(0);
    });

    const announced = screen.getAllByText(/search is currently unavailable/i);
    expect(announced.some((el) => el.closest('[aria-live]'))).toBe(true);
    expect(announced.some((el) => !el.closest('[aria-live]'))).toBe(true);
  });

  test('should surface an error when the index responds with a non-ok status', async () => {
    // Under output: 'export' a missing /search-data.json is served as an HTML
    // 404, so ok === false with a parseable body is the realistic failure.
    // mockRejectedValue only covers the network-rejection path.
    global.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    });

    render(<Search />);
    fireEvent.focus(screen.getByPlaceholderText(/search mixes and tracks/i));

    await waitFor(() => {
      expect(screen.getAllByText(/search is currently unavailable/i).length).toBeGreaterThan(0);
    });
  });

  test('should show results when searching for mix title', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Focus and type query
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '2024' } });

    await waitFor(() => {
      expect(screen.getByText('2024')).toBeInTheDocument();
      expect(screen.getByText('Best Christmas music of 2024')).toBeInTheDocument();
    });
  });

  test('should show matching tracks in results', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search for a track name
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Jingle Bells' } });

    await waitFor(() => {
      expect(screen.getByText(/Artist One - Jingle Bells/i)).toBeInTheDocument();
    });
  });

  test('should show "no results" when search returns empty', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search for non-existent term
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'xyz123nonexistent' } });

    await waitFor(() => {
      expect(screen.getAllByText(/no results found/i).length).toBeGreaterThan(0);
    });

    const announced = screen.getAllByText(/no results found/i);
    expect(announced.some((el) => el.closest('[aria-live]'))).toBe(true);
    expect(announced.some((el) => !el.closest('[aria-live]'))).toBe(true);
  });

  test('should navigate to mix page on result click', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search and click result
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '2024' } });

    // Wait for listbox to appear
    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    // Get the first result and click it
    const results = screen.getAllByRole('option');
    expect(results.length).toBeGreaterThan(0);

    fireEvent.click(results[0]);

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/mix/2024');
    });
  });

  test('should clear results when input is cleared', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search first
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '2024' } });

    await waitFor(() => {
      expect(screen.getByText('2024')).toBeInTheDocument();
    });

    // Clear input
    fireEvent.change(input, { target: { value: '' } });

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  test('should hide results when clicking outside', async () => {
    render(
      <div>
        <Search />
        <div data-testid="outside">Outside element</div>
      </div>
    );

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Show results
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '2024' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    // Click outside
    const outside = screen.getByTestId('outside');
    fireEvent.click(outside);

    // Results should be hidden
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  test('should search case-insensitively', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search with different case
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'JINGLE' } });

    await waitFor(() => {
      expect(screen.getByText(/Artist One - Jingle Bells/i)).toBeInTheDocument();
    });
  });

  test('should limit matching tracks to 3', async () => {
    render(<Search />);

    // Wait for data to load
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);

    // Search for common term that matches multiple tracks
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Artist' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    // 2024 has five matching tracks. The row must show exactly the first three.
    const option = screen.getByRole('option', { name: /2024/ });
    expect(within(option).getAllByText(/.+ - .+/)).toHaveLength(3);
  });

  test('arrow keys move the active option and aria-selected tracks it', async () => {
    render(<Search />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Artist' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    // Nothing is active until a key moves focus into the list.
    expect(input).not.toHaveAttribute('aria-activedescendant');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id);
  });

  test('Enter opens the active option and Escape collapses the combobox', async () => {
    render(<Search />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Artist' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(input).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/mix/2024');

    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  // Description and contentPreview matching used to be covered against the API
  // route. That route is gone, so these assert it through the client index.
  test('should match on description text, not just title or tracks', async () => {
    render(<Search />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);
    fireEvent.focus(input);
    // "music" appears only in the descriptions of both fixtures.
    fireEvent.change(input, { target: { value: 'music' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  test('should match on content preview text', async () => {
    render(<Search />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const input = screen.getByPlaceholderText(/search mixes and tracks/i);
    fireEvent.focus(input);
    // "holidays" appears only in the 2023 fixture's contentPreview.
    fireEvent.change(input, { target: { value: 'holidays' } });

    await waitFor(() => {
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAttribute('id', 'result-2023');
  });
});
