import { createFileRoute } from '@tanstack/react-router';
import { FamilyPage } from '@/features/family/FamilyPage';

export const Route = createFileRoute('/_warga/keluarga/')({
  component: FamilyPage,
});
