import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { FileUpload } from './file-upload';

describe('FileUpload', () => {
  it('rejects oversized files and displays clear Indonesian error', () => {
    const onChange = vi.fn();
    render(
      <FileUpload
        id="proof"
        accept={['image/jpeg', 'image/png', 'application/pdf']}
        maxBytes={5 * 1024 * 1024}
        maxFiles={1}
        onChange={onChange}
      />,
    );

    const fileInput = document.getElementById('proof') as HTMLInputElement;
    const largeFile = new File([new Uint8Array(6 * 1024 * 1024)], 'bukti.jpg', {
      type: 'image/jpeg',
    });

    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/terlalu besar/i);
  });
});
