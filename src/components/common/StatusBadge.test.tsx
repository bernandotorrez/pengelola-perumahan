import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/app/i18n';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('renders localized label and aria-hidden icon', () => {
    const { container } = render(<StatusBadge domain="bill" value="pending_verification" />);
    expect(screen.getByText('Menunggu verifikasi')).toBeInTheDocument();
    const icon = container.querySelector('.sp-icon');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });
});
