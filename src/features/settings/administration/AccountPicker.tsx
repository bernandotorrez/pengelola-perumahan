import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { listEstateProfiles } from './api';

export interface AccountPickerLabels {
  search: string;
  account: string;
  choose: string;
  none: string;
}

/**
 * Search-then-select picker over the estate's accounts (same pattern the role screen has always used).
 * `onChange` reports the chosen account, or an empty id when the search text changed and the choice was cleared.
 */
export function AccountPicker({
  estateId,
  value,
  onChange,
  labels,
}: {
  estateId: string;
  value: string;
  onChange: (userId: string, fullName: string) => void;
  labels: AccountPickerLabels;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const searchTerm = useDeferredValue(search);
  const profiles = useQuery({
    queryKey: ['staff-roles', estateId, 'profiles', searchTerm],
    enabled: Boolean(estateId),
    queryFn: () => listEstateProfiles(estateId, searchTerm),
  });

  return (
    <>
      <FormField label={labels.search}>
        <Input
          name="account_search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            onChange('', '');
          }}
        />
      </FormField>
      {profiles.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : profiles.isError ? (
        <Button variant="outline" onClick={() => void profiles.refetch()}>
          {t('common.retry')}
        </Button>
      ) : profiles.data?.length ? (
        <FormField label={labels.account}>
          <Select
            value={value}
            onValueChange={(next) =>
              onChange(next, profiles.data.find((profile) => profile.id === next)?.full_name ?? '')
            }
          >
            <SelectTrigger aria-label={labels.account}>
              <SelectValue placeholder={labels.choose} />
            </SelectTrigger>
            <SelectContent>
              {profiles.data.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : (
        <p>{labels.none}</p>
      )}
    </>
  );
}
