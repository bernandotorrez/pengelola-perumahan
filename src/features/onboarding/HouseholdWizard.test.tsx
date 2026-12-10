import '@/app/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HouseholdWizard, validateMembersStep } from './HouseholdWizard';
import * as api from './api';

describe('HouseholdWizard', () => {
  it('validates single head requirement and 16-digit NIK format', () => {
    expect(validateMembersStep([])).toMatch(/Minimal satu/);
    expect(
      validateMembersStep([
        {
          full_name: 'Siti',
          relationship: 'wife',
          gender: 'female',
          birth_date: '',
          phone: '',
          occupation: '',
          residency_status: 'permanent',
          nik: '',
        },
      ]),
    ).toMatch(/Kepala Keluarga/);

    expect(
      validateMembersStep([
        {
          full_name: 'Budi',
          relationship: 'head',
          gender: 'male',
          birth_date: '',
          phone: '',
          occupation: '',
          residency_status: 'permanent',
          nik: '12345',
        },
      ]),
    ).toMatch(/16 digit/);
  });

  it('walks through 3 steps and submits household data', async () => {
    const user = userEvent.setup();
    const submitSpy = vi.spyOn(api, 'submitHousehold').mockResolvedValue('hh-1');
    const onCompleted = vi.fn();

    render(
      <HouseholdWizard
        claims={[{ unit_id: 'u-1', unit_label: 'C-12', rt_number: 3 }]}
        defaultHeadName="Andi Wijaya"
        onCompleted={onCompleted}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByText('Kepala Keluarga')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    expect(screen.getByText('Langkah 3: Tinjau & Kirim')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Kirim ke Ketua RT' }));
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    submitSpy.mockRestore();
  });
});
