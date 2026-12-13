import type { ReactNode } from 'react';
import { AdminIdleWatcher } from '@/features/auth/components/AdminIdleWatcher';
import { DashboardShell } from './DashboardShell';

export function WargaAppShell({
  children,
  unreadNotifications = 0,
}: {
  children: ReactNode;
  unreadNotifications?: number;
}) {
  return (
    <DashboardShell area="warga" unreadNotifications={unreadNotifications}>
      {children}
    </DashboardShell>
  );
}

export function AdminAppShell({
  children,
  badges,
  unreadNotifications = 0,
}: {
  children: ReactNode;
  badges?: Record<string, number>;
  unreadNotifications?: number;
}) {
  return (
    <DashboardShell
      area="admin"
      badges={badges}
      unreadNotifications={unreadNotifications}
      extras={<AdminIdleWatcher />}
    >
      {children}
    </DashboardShell>
  );
}

export function SecurityAppShell({ children }: { children: ReactNode }) {
  return <DashboardShell area="security">{children}</DashboardShell>;
}

export function PlatformAppShell({ children }: { children: ReactNode }) {
  return (
    <DashboardShell area="platform" extras={<AdminIdleWatcher />}>
      {children}
    </DashboardShell>
  );
}
