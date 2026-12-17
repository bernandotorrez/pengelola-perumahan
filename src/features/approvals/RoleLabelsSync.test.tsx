import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { i18n } from '@/app/i18n';
import { RoleLabelsSync } from './RoleLabelsSync';

vi.mock('@/features/auth/useAuth', () => ({ useAuth: () => ({ claims: { estate_id: 'est-1' } }) }));
vi.mock('./api', () => ({
  getRoleLabels: vi.fn(async () => ({ ketua_rw: 'Ketua Paguyuban', bendahara: 'Bendahara' })),
}));

function RoleName() {
  const { t } = useTranslation();
  return <p>{t('enums.app_role.ketua_rw')}</p>;
}

describe('RoleLabelsSync', () => {
  it('makes every screen that shows a role use the estate\'s own name', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RoleLabelsSync />
        <RoleName />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Ketua Paguyuban')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Ketua Paguyuban')).toBeInTheDocument());
    expect(i18n.t('enums.app_role.bendahara')).toBe('Bendahara');
  });
});
