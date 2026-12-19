import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { listClubs } from './api';

export const CLUBS_QUERY_KEY = ['clubs'] as const;

export function useClubs() {
  return useQuery({ queryKey: CLUBS_QUERY_KEY, queryFn: listClubs });
}

/** Marks an activity that belongs to a club; renders nothing for an ordinary activity. */
export function ClubBadge({
  clubId,
  className,
}: {
  clubId: string | null | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  const clubs = useClubs();
  if (!clubId) return null;
  const name = clubs.data?.find((club) => club.id === clubId)?.name;
  return (
    <span
      className={cn(
        'inline-block rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info-text',
        className,
      )}
    >
      {name ? t('clubs.badge', { name }) : t('clubs.badge_generic')}
    </span>
  );
}
