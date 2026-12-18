import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Link2, MessageCircle, UserPlus } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { listUnits } from '@/features/structure/api';
import { formatDateTime } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { ActivationLinkDialog, type ActivationShare } from './ActivationLinkDialog';
import {
  listPendingActivations,
  reissueActivation,
  registerResident,
  type Occupancy,
  type PendingActivation,
} from './api';
import { registrationErrorKey, toRegistrationError } from './errors';

const OCCUPANCIES: Occupancy[] = ['owner', 'tenant', 'owner_family', 'other'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterResidentPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  // The database decides; this only narrows the house list for a Ketua RT to their own RT.
  const isSuperAdmin = claims?.roles.includes('super_admin') ?? false;
  const rtScopes = claims?.rt_scopes;

  const [unitId, setUnitId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [occupancy, setOccupancy] = useState<Occupancy>('owner');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reissuingId, setReissuingId] = useState<string | null>(null);
  // The link lives in component state only: closing the dialog discards it.
  const [share, setShare] = useState<ActivationShare | null>(null);

  const unitsQuery = useQuery({ queryKey: ['structure', 'units', 'all'], queryFn: listUnits });
  const pendingQuery = useQuery({
    queryKey: ['residents', 'registration', 'pending'],
    queryFn: listPendingActivations,
    gcTime: 0,
  });

  const unitOptions = useMemo(
    () =>
      (unitsQuery.data ?? [])
        .filter((unit) => isSuperAdmin || (rtScopes ?? []).includes(unit.rt_id))
        .map((unit) => ({ value: unit.id, label: unit.label })),
    [unitsQuery.data, isSuperAdmin, rtScopes],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const next: Record<string, string> = {};
    if (!unitId) next.unit = t('residentRegistration.errors.unit_required');
    if (fullName.trim().length < 2) next.fullName = t('residentRegistration.errors.name_required');
    if (!EMAIL.test(email.trim())) next.email = t('residentRegistration.errors.email_invalid');
    if (!phone) next.phone = t('residentRegistration.errors.phone_invalid');
    setErrors(next);
    if (Object.keys(next).length > 0 || !phone) return;

    setSubmitting(true);
    try {
      const issued = await registerResident({
        unitId,
        email,
        fullName,
        phone,
        occupancy,
      });
      setShare({ fullName: fullName.trim(), phone, token: issued.token, expiresAt: issued.expiresAt });
      setUnitId('');
      setFullName('');
      setEmail('');
      setPhone(null);
      setOccupancy('owner');
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
    } catch (err) {
      setFormError(t(registrationErrorKey(toRegistrationError(err).code)));
    } finally {
      setSubmitting(false);
    }
  }

  async function openLink(item: PendingActivation) {
    setReissuingId(item.userId);
    try {
      const issued = await reissueActivation(item.userId);
      setShare({ fullName: item.fullName, phone: item.phone, token: issued.token, expiresAt: issued.expiresAt });
      void queryClient.invalidateQueries({ queryKey: ['residents', 'registration', 'pending'] });
    } catch (err) {
      toast.error(t(registrationErrorKey(toRegistrationError(err).code)));
    } finally {
      setReissuingId(null);
    }
  }

  const pending = pendingQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('residentRegistration.title')}
        subtitle={t('residentRegistration.subtitle')}
        backTo="/admin/warga"
      />

      <DataPanel title={t('residentRegistration.formTitle')}>
        <form onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Alert variant="info">{t('residentRegistration.policyNote')}</Alert>
          </div>
          {formError ? (
            <div className="sm:col-span-2">
              <Alert variant="danger" title={t('residentRegistration.failedTitle')}>
                <p>{formError}</p>
              </Alert>
            </div>
          ) : null}

          <FormField label={t('residentRegistration.unit')} required error={errors.unit}>
            {unitsQuery.isLoading ? (
              <Skeleton className="h-11 w-full" />
            ) : (
              <Combobox
                options={unitOptions}
                value={unitId}
                onValueChange={setUnitId}
                placeholder={t('residentRegistration.unitPlaceholder')}
                searchPlaceholder={t('residentRegistration.unitSearch')}
                emptyText={t('residentRegistration.unitEmpty')}
              />
            )}
          </FormField>
          <FormField label={t('residentRegistration.occupancy')} required>
            <Select value={occupancy} onValueChange={(value) => setOccupancy(value as Occupancy)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OCCUPANCIES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`enums.household_occupancy.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={t('residentRegistration.fullName')} required error={errors.fullName}>
            <Input
              name="fullName"
              autoComplete="off"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </FormField>
          <FormField
            label={t('residentRegistration.email')}
            required
            hint={t('residentRegistration.emailHint')}
            error={errors.email}
          >
            <Input
              name="email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField
            label={t('residentRegistration.phone')}
            required
            hint={t('residentRegistration.phoneHint')}
            error={errors.phone}
          >
            <PhoneInput name="phone" value={phone} onValueChange={setPhone} />
          </FormField>
          <div className="flex items-end sm:col-span-2">
            <Button type="submit" loading={submitting} loadingText={t('common.saving')}>
              <UserPlus className="size-4" aria-hidden="true" />
              {t('residentRegistration.submit')}
            </Button>
          </div>
        </form>
      </DataPanel>

      <DataPanel
        title={t('residentRegistration.pendingTitle')}
        description={t('residentRegistration.pendingDescription')}
        count={pending.length}
        flush
      >
        {pendingQuery.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-24 w-full" />
          </div>
        ) : pending.length === 0 ? (
          <div className="p-4">
            <EmptyState title={t('residentRegistration.pendingEmpty')} />
          </div>
        ) : (
          <ul className="divide-y divide-divider">
            {pending.map((item) => (
              <li key={item.userId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="font-semibold text-text">
                    <span className="num">{item.unitLabel}</span> · {item.fullName}
                  </p>
                  <p className="text-sm text-text-muted">
                    {item.phone ? `${formatPhoneDisplay(item.phone)} · ` : ''}
                    {t(item.expired ? 'residentRegistration.expiredAt' : 'residentRegistration.validUntil', {
                      date: formatDateTime(item.expiresAt),
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    domain="resident_activation"
                    value={item.expired ? 'expired' : 'pending'}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={reissuingId === item.userId}
                    loadingText={t('common.saving')}
                    onClick={() => void openLink(item)}
                  >
                    {item.phone ? (
                      <MessageCircle className="size-4" aria-hidden="true" />
                    ) : (
                      <Link2 className="size-4" aria-hidden="true" />
                    )}
                    {t('residentRegistration.reissue')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DataPanel>

      <ActivationLinkDialog share={share} onClose={() => setShare(null)} />
    </div>
  );
}
