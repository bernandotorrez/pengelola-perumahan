import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AiCheckBadge } from './AiCheckBadge';

const check = (status: NonNullable<Parameters<typeof AiCheckBadge>[0]['check']>['status']) => ({
  status,
  reason: null,
  result: null,
  checked_at: null, model: null,
});

describe('AiCheckBadge', () => {
  it.each([
    [null, 'Belum dicek AI'],
    [check('queued'), 'Menunggu cek AI'],
    [check('running'), 'Menunggu cek AI'],
    [check('valid'), 'Valid (AI)'],
    [check('review'), 'Perlu dicek'],
    [check('failed'), 'Gagal dicek AI'],
    [check('skipped'), 'Tidak dicek AI'],
  ])('labels %j as %s', (value, label) => {
    render(<AiCheckBadge check={value} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
