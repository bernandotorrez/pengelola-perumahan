import { CircleAlert } from '@/components/icons';
import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from './label';

export interface FormFieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  id?: string;
  children: ReactNode;
}

export function FormField({ label, required, hint, error, id, children }: FormFieldProps) {
  const { t } = useTranslation();
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;

  const describedByParts: string[] = [];
  if (hint) describedByParts.push(hintId);
  if (error) describedByParts.push(errorId);
  const describedBy = describedByParts.length > 0 ? describedByParts.join(' ') : undefined;

  let control = children;
  if (isValidElement<Record<string, unknown>>(children)) {
    const childProps = children.props;
    const existingDescribedBy =
      typeof childProps['aria-describedby'] === 'string' ? childProps['aria-describedby'] : '';
    const mergedDescribedBy = [existingDescribedBy, describedBy].filter(Boolean).join(' ') || undefined;

    control = cloneElement(children as ReactElement<Record<string, unknown>>, {
      id: childProps.id ?? fieldId,
      'aria-invalid': error ? true : childProps['aria-invalid'],
      'aria-describedby': mergedDescribedBy,
    });
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={fieldId} className="block">
        <span>{label}</span>
        {required ? (
          <span className="ml-1.5 text-xs font-medium text-text-muted">{t('common.required')}</span>
        ) : null}
      </Label>
      {hint ? (
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {control}
      {error ? (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-danger-text">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
