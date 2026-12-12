import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { exportErrorMessageKey, exportFileName } from './api';

describe('privacy api helpers', () => {
  it('names the JSON and PDF downloads after the day', () => {
    const day = new Date('2026-12-12T20:00:00Z');
    expect(exportFileName(day)).toBe('data-saya-satupagar-2026-12-12.json');
    expect(exportFileName(day, 'pdf')).toBe('data-saya-satupagar-2026-12-12.pdf');
  });

  it('maps only the hourly limit to its own message', () => {
    expect(exportErrorMessageKey(new AppError('EXPORT_FAILED', 'privacy_tools.export_rate_limited'))).toBe(
      'privacy_tools.export_rate_limited',
    );
    expect(exportErrorMessageKey(new AppError('EXPORT_FAILED', 'common.not_found'))).toBe('privacy_tools.export_failed');
    expect(exportErrorMessageKey(new Error('boom'))).toBe('privacy_tools.export_failed');
  });
});
