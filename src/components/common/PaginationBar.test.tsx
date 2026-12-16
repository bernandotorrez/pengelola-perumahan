import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PaginationBar } from './PaginationBar';

function setup(over: Partial<Parameters<typeof PaginationBar>[0]> = {}) {
  const props = {
    page: 1,
    pageSize: 10,
    total: 95,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    ...over,
  };
  render(<PaginationBar {...props} />);
  return props;
}

describe('PaginationBar', () => {
  it('summarises the visible rows and moves to the next page', async () => {
    const user = userEvent.setup();
    const props = setup();
    expect(screen.getByText('Menampilkan 1–10 dari 95')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(props.onPageChange).toHaveBeenCalledWith(2);
  });

  it('shows the short last page and disables Next there', () => {
    setup({ page: 10 });
    expect(screen.getByText('Menampilkan 91–95 dari 95')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).not.toHaveAttribute('aria-disabled');
  });

  it('shows first, last and the neighbours of the current page with gaps', () => {
    setup({ page: 5 });
    const nav = screen.getByRole('navigation', { name: 'Navigasi halaman' });
    const labels = within(nav)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels).toEqual(['Sebelumnya', '1', '4', '5', '6', '10', 'Berikutnya']);
    expect(within(nav).getAllByText('…')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Halaman 5' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows every page when there are only a few', () => {
    setup({ total: 30 });
    const nav = screen.getByRole('navigation', { name: 'Navigasi halaman' });
    expect(within(nav).queryByText('…')).not.toBeInTheDocument();
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Sebelumnya', '1', '2', '3', 'Berikutnya',
    ]);
  });

  it('jumps to a page number', async () => {
    const user = userEvent.setup();
    const props = setup({ page: 5 });
    await user.click(screen.getByRole('button', { name: 'Halaman 10' }));
    expect(props.onPageChange).toHaveBeenCalledWith(10);
  });

  it('changes the page size', async () => {
    const user = userEvent.setup();
    const props = setup();
    await user.selectOptions(screen.getByLabelText('Per halaman'), '25');
    expect(props.onPageSizeChange).toHaveBeenCalledWith(25);
  });

  it('renders nothing when there are no rows', () => {
    const { container } = render(
      <PaginationBar page={1} pageSize={10} total={0} onPageChange={() => undefined} onPageSizeChange={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('ignores clicks on an unavailable button instead of moving the page', async () => {
    const user = userEvent.setup();
    const props = setup();
    await user.click(screen.getByRole('button', { name: 'Sebelumnya' }));
    expect(props.onPageChange).not.toHaveBeenCalled();
  });

  it('marks every page button unavailable while loading and ignores their clicks', async () => {
    const user = userEvent.setup();
    const props = setup({ loading: true, page: 5 });
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(props.onPageChange).not.toHaveBeenCalled();
  });

  it('keeps keyboard focus on the button that was used when the next page starts loading', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    const { rerender } = render(
      <PaginationBar page={1} pageSize={10} total={95} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />,
    );
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toHaveFocus();
    rerender(
      <PaginationBar page={2} pageSize={10} total={95} loading onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />,
    );
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toHaveFocus();
  });

  it('keeps the page size selector usable while loading so focus is never lost there', () => {
    setup({ loading: true });
    expect(screen.getByLabelText('Per halaman')).toBeEnabled();
  });
});
