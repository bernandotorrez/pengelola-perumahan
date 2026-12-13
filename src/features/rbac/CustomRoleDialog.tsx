import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import {
  BUNDLE_ROLES,
  createEstateRole,
  DESCRIPTION_MAX,
  estateRolesKey,
  NAME_MAX,
  NAME_MIN,
  staffRolesKey,
  updateEstateRole,
  type BundleRole,
  type EstateRole,
  type EstateRoleInput,
} from './api';

const FIELD_IDS = { name: 'custom-role-name', description: 'custom-role-description' };
const roleBoxId = (role: BundleRole) => `custom-role-base-${role}`;

/** Pure validation, shared by the live hints and the submit gate. */
export function validateCustomRole(input: EstateRoleInput) {
  const nameLength = input.name.trim().length;
  return {
    name: nameLength < NAME_MIN || nameLength > NAME_MAX,
    description: input.description.trim().length > DESCRIPTION_MAX,
    roles: input.baseRoles.length === 0,
  };
}

/**
 * Create or edit a custom role (a named bundle of system roles). Render it only while open:
 * closing unmounts it, which resets the form and returns focus to the control that opened it.
 */
export function CustomRoleDialog({
  role,
  onClose,
  onSaved,
}: {
  role?: EstateRole;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { claims, session, refresh } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [baseRoles, setBaseRoles] = useState<BundleRole[]>(role?.baseRoles ?? []);
  const [touched, setTouched] = useState({ name: false, description: false, roles: false });
  const [submitted, setSubmitted] = useState(false);

  const input: EstateRoleInput = { name, description, baseRoles };
  const invalid = validateCustomRole(input);
  const show = (field: keyof typeof touched) => submitted || touched[field];

  const save = useMutation({
    mutationFn: async () => {
      if (role) await updateEstateRole(role.id, input);
      else await createEstateRole(input);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: estateRolesKey(estateId) }),
        client.invalidateQueries({ queryKey: staffRolesKey }),
      ]);
      // The signed-in admin may hold this custom role: pick up the changed roles.
      if (role?.holders.some((holder) => holder.userId === session?.user.id)) await refresh();
      onSaved(t(role ? 'rbac.custom.updated' : 'rbac.custom.created', { name: name.trim() }));
      onClose();
    },
  });

  const failure = save.isError ? toAppError(save.error) : null;
  const nameTaken = failure?.messageKey === 'rbac.name_taken';

  const nameError =
    nameTaken && failure
      ? t(failure.messageKey)
      : show('name') && invalid.name
        ? t('rbac.custom.form.name_invalid')
        : undefined;
  const descriptionError =
    show('description') && invalid.description ? t('rbac.custom.form.description_invalid') : undefined;
  const rolesError = show('roles') && invalid.roles ? t('rbac.custom.form.roles_required') : undefined;

  const addsRt =
    Boolean(role && role.holderCount > 0) &&
    baseRoles.includes('ketua_rt') &&
    !role?.baseRoles.includes('ketua_rt');
  const bundleChanged =
    role !== undefined &&
    (role.baseRoles.length !== baseRoles.length ||
      role.baseRoles.some((base) => !baseRoles.includes(base)));

  function toggle(base: BundleRole, checked: boolean) {
    save.reset();
    setTouched((state) => ({ ...state, roles: true }));
    setBaseRoles((current) => {
      const next = checked ? [...current, base] : current.filter((value) => value !== base);
      return BUNDLE_ROLES.filter((value) => next.includes(value));
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    save.reset();
    const firstInvalid = invalid.name
      ? FIELD_IDS.name
      : invalid.description
        ? FIELD_IDS.description
        : invalid.roles
          ? roleBoxId(BUNDLE_ROLES[0])
          : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    save.mutate();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogHeader className="mb-0">
            <DialogTitle>
              {t(role ? 'rbac.custom.form.edit_title' : 'rbac.custom.form.create_title')}
            </DialogTitle>
            <DialogDescription>{t('rbac.custom.form.dialog_description')}</DialogDescription>
          </DialogHeader>

          {failure && !nameTaken ? (
            <Alert variant="danger">{t(failure.messageKey, t('errors.unknown'))}</Alert>
          ) : null}

          <FormField
            id={FIELD_IDS.name}
            label={t('rbac.custom.form.name')}
            required
            hint={t('rbac.custom.form.name_hint')}
            error={nameError}
          >
            <Input
              name="name"
              autoComplete="off"
              value={name}
              onBlur={() => setTouched((state) => ({ ...state, name: true }))}
              onChange={(event) => {
                save.reset();
                setName(event.target.value);
              }}
            />
          </FormField>

          <FormField
            id={FIELD_IDS.description}
            label={t('rbac.custom.form.description')}
            hint={t('rbac.custom.form.description_hint')}
            error={descriptionError}
          >
            <Textarea
              name="description"
              rows={3}
              value={description}
              onBlur={() => setTouched((state) => ({ ...state, description: true }))}
              onChange={(event) => {
                save.reset();
                setDescription(event.target.value);
              }}
            />
          </FormField>
          <p className="-mt-2 text-xs text-text-muted">
            {t('rbac.custom.form.counter', {
              count: description.trim().length,
              max: DESCRIPTION_MAX,
            })}
          </p>

          <fieldset className="space-y-3" aria-describedby="custom-role-roles-hint">
            <legend className="text-sm font-semibold text-text">
              {t('rbac.custom.form.roles_legend')}{' '}
              <span className="text-xs font-medium text-text-muted">{t('common.required')}</span>
            </legend>
            <p id="custom-role-roles-hint" className="text-sm text-text-muted">
              {t('rbac.custom.form.roles_hint')}
            </p>
            <ul className="space-y-2">
              {BUNDLE_ROLES.map((base) => (
                <li
                  key={base}
                  className="flex items-start gap-3 rounded-xl border border-divider bg-surface p-3"
                >
                  <Checkbox
                    id={roleBoxId(base)}
                    checked={baseRoles.includes(base)}
                    aria-describedby={`${roleBoxId(base)}-desc`}
                    onCheckedChange={(checked) => toggle(base, checked === true)}
                  />
                  <div className="min-w-0 space-y-0.5">
                    <label htmlFor={roleBoxId(base)} className="font-semibold text-text">
                      {t(`enums.app_role.${base}`)}
                    </label>
                    <p id={`${roleBoxId(base)}-desc`} className="text-sm text-text-muted">
                      {t(`rbac.role_info.${base}.summary`)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {rolesError ? (
              <p role="alert" className="text-sm font-medium text-danger-text">
                {rolesError}
              </p>
            ) : null}
          </fieldset>

          <Alert variant="warning" title={t('rbac.custom.form.warning_title')}>
            {t('rbac.custom.form.warning_body')}
          </Alert>
          {role && role.holderCount > 0 && bundleChanged ? (
            <Alert variant="info">
              {t('rbac.custom.form.affected', { count: role.holderCount })}
            </Alert>
          ) : null}
          {addsRt ? <Alert variant="warning">{t('rbac.custom.form.rt_hint')}</Alert> : null}

          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose} disabled={save.isPending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t(role ? 'rbac.custom.form.submit_edit' : 'rbac.custom.form.submit_create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
