import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/app/i18n';
import { FormField } from './form-field';
import { Input } from './input';

describe('FormField', () => {
  it('associates label, aria-invalid, and aria-describedby error text', () => {
    render(
      <FormField label="Nama lengkap" required error="Nama wajib diisi">
        <Input />
      </FormField>,
    );

    const input = screen.getByLabelText(/Nama lengkap/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const errorEl = document.getElementById(describedBy!);
    expect(errorEl).toHaveTextContent('Nama wajib diisi');
  });
});
