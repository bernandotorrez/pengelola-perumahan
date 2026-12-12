import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format, parseISO, subYears } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { updateVotingDelegate, type FamilyBundle } from './api';

export function VotingDelegateCard({ family }: { family: FamilyBundle }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const hintId = useId();
  const [adultCutoff] = useState(() => {
    const jakartaToday = formatInTimeZone(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    return format(subYears(parseISO(jakartaToday), 17), 'yyyy-MM-dd');
  });
  const { household, residents } = family;
  const selectedId = household.voting_delegate_resident_id;
  const eligible = residents.filter((member) =>
    member.is_active && member.id !== household.head_resident_id &&
    Boolean(member.birth_date && member.birth_date <= adultCutoff),
  );
  const selectedIneligible = Boolean(selectedId && !eligible.some((member) => member.id === selectedId));
  const save = useMutation({
    mutationFn: (id: string | null) => updateVotingDelegate(household.id, id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<FamilyBundle>(['family', household.id], (previous) => previous && ({
        ...previous,
        household: { ...previous.household, voting_delegate_resident_id: id },
      }));
      void queryClient.invalidateQueries({ queryKey: ['family', household.id] });
      void queryClient.invalidateQueries({ queryKey: ['polls'] });
      toast.success(t('voting_rights.delegate_saved'));
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('voting_rights.delegation_title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p id={hintId} className="text-sm text-text-muted">{t('voting_rights.delegation_hint')}</p>
        <Select disabled={save.isPending} value={selectedId ?? 'none'}
          onValueChange={(id) => save.mutate(id === 'none' ? null : id)}>
          <SelectTrigger aria-label={t('voting_rights.delegation_label')} aria-describedby={hintId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('voting_rights.head_only')}</SelectItem>
            {selectedIneligible && selectedId && (
              <SelectItem value={selectedId} disabled>{t('voting_rights.ineligible_delegate')}</SelectItem>
            )}
            {eligible.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.user_id ? member.full_name : t('voting_rights.unlinked_member', { name: member.full_name })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {save.isPending && <p role="status" className="text-sm text-text-muted">{t('common.saving')}</p>}
        {save.isError && (
          <Alert variant="danger" title={t('voting_rights.delegate_failed')} />
        )}
      </CardContent>
    </Card>
  );
}
