import '@/app/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase';
import { IdentityRevealDialog } from './IdentityRevealDialog';

describe('IdentityRevealDialog', () => {
  it('calls audited JSONB reveal RPC and displays plaintext value on success', async () => {
    const user = userEvent.setup();
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: { ok: true, value: '3201010101011234' },
      error: null,
    } as never);

    render(
      <IdentityRevealDialog
        open
        onOpenChange={vi.fn()}
        targetType="resident"
        targetId="res-1"
        subjectLabel="Budi Santoso"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tampilkan 60 detik' }));

    expect(rpcSpy).toHaveBeenCalledWith('reveal_resident_identity', {
      p_resident_id: 'res-1',
      p_reason_code: 'data_verification',
      p_reason_text: undefined,
    });
    expect(await screen.findByTestId('revealed-identity-value')).toHaveTextContent(
      '3201010101011234',
    );
    rpcSpy.mockRestore();
  });
});
