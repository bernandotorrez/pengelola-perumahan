import type { Session } from '@supabase/supabase-js';

export type AppRole =
  | 'super_admin'
  | 'ketua_rw'
  | 'ketua_rt'
  | 'bendahara'
  | 'sekretaris'
  | 'koordinator_security'
  | 'security'
  | 'warga';

export interface AppClaims {
  estate_id: string | null;
  roles: AppRole[];
  rt_scopes: string[];
  household_id: string | null;
  household_move_in: string | null;
  occupied_unit_ids: string[];
  owned_unit_ids: string[];
  is_household_head: boolean;
  claims_version: number;
  aal: 'aal1' | 'aal2';
}

export interface AuthState {
  session: Session | null;
  claims: AppClaims | null;
  nextAal: 'aal1' | 'aal2' | null;
  isLoading: boolean;
}

export const defaultAuthState: AuthState = {
  session: null,
  claims: null,
  nextAal: null,
  isLoading: false,
};
