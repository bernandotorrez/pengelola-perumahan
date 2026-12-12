import { createFileRoute } from '@tanstack/react-router';
import { AssetCataloguePage } from '@/features/assets/AssetCataloguePage';

export const Route = createFileRoute('/_warga/aset/')({
  component: AssetCataloguePage,
});
