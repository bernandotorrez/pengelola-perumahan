import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import {
  createClub,
  listClubMembers,
  removeClubMember,
  setClubActive,
  updateClub,
  type ClubRow,
} from './api';
import { CLUBS_QUERY_KEY, useClubs } from './ClubBadge';

const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });

export function AdminClubsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estate = claims?.estate_id ?? '';
  const clubs = useClubs();
  const rows = clubs.data ?? [];

  const [editing, setEditing] = useState<ClubRow | 'new' | null>(null);
  const [viewing, setViewing] = useState<ClubRow | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: CLUBS_QUERY_KEY });
  const onError = (error: unknown) => toast.error(t(toAppError(error).messageKey, t('errors.unknown')));

  const toggleActive = useMutation({
    mutationFn: (club: ClubRow) => setClubActive(club.id, !club.is_active),
    onSuccess: () => {
      toast.success(t('clubs.admin.saved'));
      void refresh();
    },
    onError,
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('clubs.admin.heading')}
        subtitle={t('clubs.admin.subtitle')}
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            {t('clubs.admin.create')}
          </Button>
        }
      />
      {clubs.isPending ? <p role="status">{t('common.loading')}</p> : null}
      {clubs.isError ? <Alert variant="danger" title={t('clubs.load_error')} /> : null}
      {clubs.isSuccess ? (
        <DataPanel title={t('clubs.admin.list')} count={rows.length} flush={rows.length > 0}>
          {rows.length === 0 ? (
            <EmptyState
              icon={<Users aria-hidden="true" />}
              title={t('clubs.empty')}
              description={t('clubs.admin.empty_hint')}
            />
          ) : (
            <div {...scrollRegionProps(t('clubs.admin.table_label'))}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('clubs.admin.col_club')}</th>
                    <th scope="col">{t('clubs.admin.col_members')}</th>
                    <th scope="col">{t('clubs.admin.col_status')}</th>
                    <th scope="col">{t('clubs.admin.col_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((club) => (
                    <tr key={club.id}>
                      <td data-label={t('clubs.admin.col_club')} className="min-w-0">
                        <p className="wrap-anywhere font-semibold">{club.name}</p>
                        {club.sport ? <p className="text-sm text-text-muted">{club.sport}</p> : null}
                      </td>
                      <td data-label={t('clubs.admin.col_members')}>{club.member_count}</td>
                      <td data-label={t('clubs.admin.col_status')} className="text-sm text-text-muted">
                        {club.is_active ? t('clubs.admin.active') : t('clubs.admin.inactive')}
                      </td>
                      <td data-label={t('clubs.admin.col_actions')}>
                        <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={t('clubs.admin.edit_label', { name: club.name })}
                            onClick={() => setEditing(club)}
                          >
                            {t('clubs.admin.edit')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={t('clubs.admin.members_label', { name: club.name })}
                            onClick={() => setViewing(club)}
                          >
                            {t('clubs.admin.members')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={toggleActive.isPending && toggleActive.variables?.id === club.id}
                            aria-label={
                              club.is_active
                                ? t('clubs.admin.deactivate_label', { name: club.name })
                                : t('clubs.admin.activate_label', { name: club.name })
                            }
                            onClick={() => toggleActive.mutate(club)}
                          >
                            {club.is_active ? t('clubs.admin.deactivate') : t('clubs.admin.activate')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DataPanel>
      ) : null}

      {editing ? (
        <ClubFormDialog
          key={editing === 'new' ? 'new' : editing.id}
          estate={estate}
          club={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      ) : null}
      {viewing ? (
        <ClubMembersDialog club={viewing} onClose={() => setViewing(null)} onChanged={() => void refresh()} />
      ) : null}
    </div>
  );
}

function ClubFormDialog({
  estate,
  club,
  onClose,
  onSaved,
}: {
  estate: string;
  club: ClubRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(club?.name ?? '');
  const [sport, setSport] = useState(club?.sport ?? '');
  const [description, setDescription] = useState(club?.description ?? '');
  const save = useMutation({
    mutationFn: () => {
      const input = { name, sport, description };
      return club ? updateClub(club.id, input) : createClub(estate, input);
    },
    onSuccess: () => {
      toast.success(t('clubs.admin.saved'));
      onSaved();
    },
    onError: (error) => toast.error(t(toAppError(error).messageKey, t('clubs.admin.save_error'))),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{club ? t('clubs.admin.edit_title') : t('clubs.admin.create')}</DialogTitle>
          <DialogDescription>{t('clubs.admin.form_hint')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim().length < 3) {
              toast.error(t('clubs.admin.name_short'));
              return;
            }
            save.mutate();
          }}
        >
          <FormField label={t('clubs.admin.name')} required>
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('clubs.admin.sport')} hint={t('clubs.admin.sport_hint')}>
            <Input value={sport} maxLength={40} onChange={(e) => setSport(e.target.value)} />
          </FormField>
          <FormField label={t('clubs.admin.description')}>
            <Textarea value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              {t('clubs.admin.save')}
            </Button>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              {t('clubs.admin.close')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ClubMembersDialog({
  club,
  onClose,
  onChanged,
}: {
  club: ClubRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: ['clubs', 'members', club.id],
    queryFn: () => listClubMembers(club.id),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => removeClubMember(club.id, userId),
    onSuccess: () => {
      toast.success(t('clubs.admin.member_removed'));
      void queryClient.invalidateQueries({ queryKey: ['clubs', 'members', club.id] });
      onChanged();
    },
    onError: (error) => toast.error(t(toAppError(error).messageKey, t('errors.unknown'))),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('clubs.admin.members_title', { name: club.name })}</DialogTitle>
          <DialogDescription>{t('clubs.admin.members_hint')}</DialogDescription>
        </DialogHeader>
        {members.isPending ? <p role="status">{t('common.loading')}</p> : null}
        {members.isError ? <Alert variant="danger" title={t('clubs.load_error')} /> : null}
        {members.isSuccess && members.data.length === 0 ? (
          <p className="text-sm text-text-muted">{t('clubs.admin.no_members')}</p>
        ) : null}
        <ul className="max-h-80 divide-y divide-divider overflow-y-auto">
          {(members.data ?? []).map((member) => (
            <li key={member.user_id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="wrap-anywhere font-medium">{member.full_name}</p>
                <p className="text-sm text-text-muted">
                  {t('clubs.admin.joined', { date: dateFormat.format(new Date(member.joined_at)) })}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                loading={remove.isPending && remove.variables === member.user_id}
                aria-label={t('clubs.admin.remove_label', { name: member.full_name })}
                onClick={() => remove.mutate(member.user_id)}
              >
                {t('clubs.admin.remove')}
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
