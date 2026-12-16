import { describe, expect, it, vi } from 'vitest';
import { proofCheckPollMs } from './aiProofApi';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const item = (status: string | null) => ({ ai_check: status ? { status } : null });

describe('proofCheckPollMs', () => {
  it('polls while a check is waiting or running', () => {
    expect(proofCheckPollMs([item('valid'), item('queued')])).toBe(15000);
    expect(proofCheckPollMs([item('running')])).toBe(15000);
  });

  it('stops polling once nothing is pending', () => {
    expect(proofCheckPollMs([item('valid'), item('review'), item('failed'), item('skipped'), item(null)])).toBe(false);
    expect(proofCheckPollMs([])).toBe(false);
    expect(proofCheckPollMs(undefined)).toBe(false);
  });
});
