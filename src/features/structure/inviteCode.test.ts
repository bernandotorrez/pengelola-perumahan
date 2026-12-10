import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase';
import { generateUnitInviteCode, redeemUnitInviteCode } from './api';

describe('unit invite api', () => {
  it('calls generate_unit_invite_code RPC', async () => {
    const spy = vi
      .spyOn(supabase, 'rpc')
      .mockResolvedValue({ data: 'KIR2-ABCD-EFGH', error: null } as never);

    const code = await generateUnitInviteCode('unit-1');
    expect(code).toBe('KIR2-ABCD-EFGH');
    expect(spy).toHaveBeenCalledWith('generate_unit_invite_code', { p_unit_id: 'unit-1' });
    spy.mockRestore();
  });

  it('calls redeem_unit_invite_code RPC and returns structured result', async () => {
    const spy = vi
      .spyOn(supabase, 'rpc')
      .mockResolvedValue({
        data: { ok: false, error: 'invite.locked' },
        error: null,
      } as never);

    const res = await redeemUnitInviteCode('KIR2-XXXX-YYYY');
    expect(res).toEqual({ ok: false, error: 'invite.locked' });
    expect(spy).toHaveBeenCalledWith('redeem_unit_invite_code', { p_code: 'KIR2-XXXX-YYYY' });
    spy.mockRestore();
  });
});
