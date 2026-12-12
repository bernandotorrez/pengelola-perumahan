import type { Enums } from '@/lib/database.types';

export const vendorCategories = [
  'cleaning',
  'security',
  'electrical',
  'landscaping',
  'building_repair',
  'waste_collection',
  'water',
  'other',
] as const satisfies readonly Enums<'vendor_category'>[];

export const vendorStatuses = ['active', 'inactive', 'blocked'] as const satisfies readonly Enums<'vendor_status'>[];

export const contractStatuses = [
  'draft',
  'active',
  'expired',
  'terminated',
] as const satisfies readonly Enums<'contract_status'>[];
