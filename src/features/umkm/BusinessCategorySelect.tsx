import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessCategory } from './api';

const categories = [
  'food_beverage',
  'snacks_cakes',
  'services',
  'fashion',
  'crafts',
  'health_beauty',
  'electronics_repair',
  'tutoring',
  'other',
] as const satisfies readonly BusinessCategory[];

type CategorySelectProps = Omit<ComponentProps<'select'>, 'onChange'> & {
  onCategoryChange: (category: BusinessCategory | '') => void;
  emptyLabel: string;
};

export function BusinessCategorySelect({
  onCategoryChange,
  emptyLabel,
  ...props
}: CategorySelectProps) {
  const { t } = useTranslation();
  return (
    <select
      {...props}
      onChange={(event) => {
        const category = categories.find((value) => value === event.target.value);
        onCategoryChange(category ?? '');
      }}
      className="focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text"
    >
      <option value="">{emptyLabel}</option>
      {categories.map((category) => (
        <option key={category} value={category}>
          {t(`umkm.categories.${category}`)}
        </option>
      ))}
    </select>
  );
}
