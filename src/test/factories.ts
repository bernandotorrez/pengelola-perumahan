import type { AppClaims, AuthState } from '@/features/auth/types';

export function makeClaims(overrides: Partial<AppClaims> = {}): AppClaims {
  return {
    estate_id: '00000000-0000-0000-0000-000000000001',
    roles: ['warga'],
    rt_scopes: [],
    household_id: '00000000-0000-0000-0000-000000000401',
    household_move_in: '2025-01-01',
    occupied_unit_ids: ['unit-c12'],
    owned_unit_ids: [],
    is_household_head: true,
    claims_version: 1,
    aal: 'aal1',
    ...overrides,
  };
}

export function makeAuthState(overrides: Partial<AuthState> = {}): AuthState {
  return {
    session: {
      access_token: 'test-token',
      refresh_token: 'test-refresh',
      expires_in: 3600,
      token_type: 'bearer',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        email: 'warga.c12@kir2.test',
        app_metadata: {},
        user_metadata: { full_name: 'Bu Sari' },
        aud: 'authenticated',
        created_at: '2026-01-01T00:00:00Z',
      },
    },
    claims: makeClaims(),
    nextAal: 'aal1',
    isLoading: false,
    ...overrides,
  };
}
