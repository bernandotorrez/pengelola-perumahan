import { createFileRoute } from '@tanstack/react-router';
import { CashAccountsPage } from '@/features/finance/CashAccountsPage';

export const Route = createFileRoute('/_admin/admin/kas/')({
  component: CashAccountsPage,
});
