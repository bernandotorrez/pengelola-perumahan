import { createFileRoute } from '@tanstack/react-router';
import { CashTransactionsPage } from '@/features/finance/CashTransactionsPage';

export const Route = createFileRoute('/_admin/admin/kas/transaksi')({
  component: CashTransactionsPage,
});
