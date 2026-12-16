import { createFileRoute } from '@tanstack/react-router';
import { requireEstateAdmin } from '@/features/settings/administration/api';
import { AiCheckSettingsPage } from '@/features/settings/administration/AiCheckSettingsPage';

export const Route = createFileRoute('/_admin/admin/pengaturan/ai')({
  beforeLoad: requireEstateAdmin,
  component: AiCheckSettingsPage,
});
