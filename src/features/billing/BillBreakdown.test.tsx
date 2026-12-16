import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BillBreakdown } from './BillBreakdown';

describe('BillBreakdown', () => {
  it('lists every component with its amount', () => {
    render(
      <BillBreakdown
        items={[
          { name: 'Iuran Kas', amount: 20000 },
          { name: 'Iuran Security', amount: 95000 },
          { name: 'Iuran Sampah', amount: 35000 },
        ]}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Iuran Security')).toBeInTheDocument();
    expect(screen.getByText(/95\.000/)).toBeInTheDocument();
  });

  it('renders nothing for a bill without components', () => {
    const { container } = render(<BillBreakdown items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
