import type { Enums } from '@/lib/database.types';

export const ticketStatuses = [
  'open',
  'scheduled',
  'in_progress',
  'done',
  'cancelled',
] as const satisfies readonly Enums<'ticket_status'>[];

export const ticketPriorities = [
  'low',
  'medium',
  'high',
  'urgent',
] as const satisfies readonly Enums<'ticket_priority'>[];

export const maintenanceIntervals = [
  'weekly',
  'monthly',
  'quarterly',
  'semiannual',
  'yearly',
] as const satisfies readonly Enums<'maintenance_interval'>[];

export const OPEN_STATUSES: readonly Enums<'ticket_status'>[] = ['open', 'scheduled', 'in_progress'];

/** Next states a ticket can move to; mirrors update_ticket_status on the server. */
export const NEXT_STATUSES: Record<Enums<'ticket_status'>, readonly Enums<'ticket_status'>[]> = {
  open: ['scheduled', 'in_progress', 'cancelled'],
  scheduled: ['in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};
