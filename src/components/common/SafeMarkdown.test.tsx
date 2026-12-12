import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown } from './SafeMarkdown';

describe('SafeMarkdown', () => {
  it('strips dangerous HTML/script payloads and blocks javascript: URLs while allowing safe links', () => {
    const { container } = render(
      <SafeMarkdown
        content={`# Judul Pengumuman\n\nHalo **warga**, kunjungi [Situs Resmi](https://satupagar.id) atau [XSS](javascript:alert(1)).\n\n<script>alert('xss')</script><img src=x onerror=alert(1) />`}
      />,
    );

    expect(screen.getByText('Judul Pengumuman')).toBeInTheDocument();
    const safeLink = screen.getByRole('link', { name: 'Situs Resmi' });
    expect(safeLink).toHaveAttribute('target', '_blank');
    expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.queryByRole('link', { name: 'XSS' })).not.toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toContain('onerror');
    expect(container.innerHTML).not.toContain('javascript:');
  });
});
