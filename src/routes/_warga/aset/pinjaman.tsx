import { createFileRoute } from '@tanstack/react-router';
import { ResidentAssetLoansPage } from '@/features/assets/ResidentAssetLoansPage';

export const Route = createFileRoute('/_warga/aset/pinjaman')({
  component: ResidentAssetLoansPage,
});
