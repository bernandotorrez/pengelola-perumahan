import { createFileRoute } from '@tanstack/react-router';
import { requireEstateAdmin } from '@/features/settings/administration/api';
import { EstateSettingsPage } from '@/features/settings/administration/EstateSettingsPage';

export const Route = createFileRoute('/_admin/admin/pengaturan/')({
  beforeLoad: requireEstateAdmin,
  component: EstateSettingsPage,
});
