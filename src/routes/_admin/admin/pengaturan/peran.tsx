import { createFileRoute } from '@tanstack/react-router';
import { requireEstateAdmin } from '@/features/settings/administration/api';
import { RoleManagementPage } from '@/features/settings/administration/RoleManagementPage';

export const Route = createFileRoute('/_admin/admin/pengaturan/peran')({
  beforeLoad: requireEstateAdmin,
  component: RoleManagementPage,
});
