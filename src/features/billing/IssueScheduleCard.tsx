import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { getFinanceSettings, updateFinanceSettings } from '@/features/finance/api';
import { toAppError } from '@/lib/errors';
import { hasIplBillsForPeriod } from './api';
import { formatIssuePreview, formatMonthYear, todayInJakarta } from './issueSchedule';

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

/** When the monthly IPL bills are issued by themselves: on/off and the day of the month. */
export function IssueScheduleCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ['finance', 'settings'], queryFn: getFinanceSettings });
  // "Today" and the month come from Jakarta, the same calendar the daily job uses.
  const today = todayInJakarta();
  const thisPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  const issuedQuery = useQuery({
    queryKey: ['billing', 'ipl-issued', thisPeriod],
    queryFn: () => hasIplBillsForPeriod(thisPeriod),
  });
  const thisMonthIssued = issuedQuery.data;
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const [autoDraft, setAutoDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  const settings = settingsQuery.data;
  const day = dayDraft ?? String(settings?.ipl_issue_day ?? 1);
  const auto = autoDraft ?? settings?.ipl_auto_issue ?? true;
  const dueDay = settings?.ipl_due_day ?? 10;
  const tooLate = auto && Number(day) > dueDay;
  // Auto-issue is on but this month's day has passed without bills: the daily job will not catch up.
  const missedThisMonth = auto && !tooLate && thisMonthIssued === false && Number(day) <= today.getDate();

  async function handleSave() {
    setSaving(true);
    try {
      await updateFinanceSettings({ ipl_issue_day: Number(day), ipl_auto_issue: auto });
      toast.success('Jadwal terbit disimpan.');
      // Refetch first so the form never flashes back to the old saved value.
      await queryClient.invalidateQueries({ queryKey: ['finance', 'settings'] });
      setDayDraft(null);
      setAutoDraft(null);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  if (settingsQuery.isLoading) return <Skeleton className="h-28 w-full" />;

  return (
    <section className="space-y-3 rounded-xl border border-divider p-4" aria-labelledby="issue-schedule-title">
      <h3 id="issue-schedule-title" className="text-base font-semibold text-text">
        Jadwal terbit otomatis
      </h3>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="issue-auto" className="text-base text-text">
          Terbitkan otomatis
        </label>
        <Switch
          id="issue-auto"
          aria-label="Terbitkan otomatis"
          checked={auto}
          disabled={saving}
          onCheckedChange={setAutoDraft}
        />
      </div>
      <FormField label="Tanggal terbit">
        <select
          className="sp-field min-h-[44px]"
          value={day}
          disabled={!auto || saving}
          onChange={(e) => setDayDraft(e.target.value)}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </FormField>
      {!auto ? (
        <p className="text-sm text-text-muted">
          Penerbitan otomatis mati. Terbitkan manual dengan tombol di bawah.
        </p>
      ) : tooLate ? (
        <p className="text-sm font-medium text-danger-text" role="alert">
          Tanggal terbit tidak boleh melewati tanggal jatuh tempo (tanggal {dueDay}).
        </p>
      ) : missedThisMonth ? (
        <p className="text-sm font-medium text-warning-text" role="status">
          Tagihan {formatMonthYear(today)} belum terbit dan tanggal {day} sudah lewat. Terbitkan
          sendiri dengan tombol di bawah; penerbitan otomatis berikutnya bulan depan.
        </p>
      ) : (
        <p className="text-sm text-text-muted">
          {formatIssuePreview({
            today,
            issueDay: Number(day),
            dueDay,
            thisMonthIssued: thisMonthIssued === true,
          })}
        </p>
      )}
      <Button type="button" size="sm" loading={saving} disabled={tooLate} onClick={() => void handleSave()}>
        Simpan Jadwal
      </Button>
    </section>
  );
}
