import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Store } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { listDirectory, type BusinessCategory } from './api';
import { BusinessCategorySelect } from './BusinessCategorySelect';
import { BusinessPhotoImage } from './BusinessDetails';
import { useBusinessScope } from './queries';

export function BusinessDirectoryPage() {
  const { t } = useTranslation();
  const { estateId, ownerId, queryKey } = useBusinessScope();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<BusinessCategory | ''>('');
  const searchTerm = useDeferredValue(search.trim());
  const directory = useInfiniteQuery({
    queryKey: [...queryKey, estateId, ownerId, 'directory', category, searchTerm],
    enabled: Boolean(estateId && ownerId),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => listDirectory(estateId, category, searchTerm, pageParam),
    getNextPageParam: (page) => page.nextPage,
  });
  const businesses = directory.data?.pages.flatMap((page) => page.businesses) ?? [];

  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <PageHeader
        title={t('umkm.directory')}
        backTo="/"
        actions={
          <Button asChild variant="outline">
            <Link to="/umkm/usaha-saya">{t('umkm.my_businesses')}</Link>
          </Button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FormField label={t('umkm.search')}>
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={100}
          />
        </FormField>
        <FormField label={t('umkm.category')}>
          <BusinessCategorySelect
            value={category}
            emptyLabel={t('umkm.all_categories')}
            onCategoryChange={setCategory}
          />
        </FormField>
      </div>
      {directory.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : directory.isError && !directory.data ? (
        <Alert
          variant="danger"
          title={t('umkm.load_failed')}
          action={
            <Button variant="outline" onClick={() => void directory.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : businesses.length === 0 ? (
        <div role="status">
          <EmptyState
            title={t(searchTerm || category ? 'umkm.no_results' : 'umkm.empty_directory')}
            icon={<Store aria-hidden="true" />}
          />
        </div>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((business) => (
              <li key={business.id}>
                <Card className="h-full space-y-3">
                  {business.logo_path && (
                    <BusinessPhotoImage
                      path={business.logo_path}
                      alt={t('umkm.logo_alt', { name: business.name })}
                      className="h-16 w-16 rounded-[10px] border border-divider object-cover"
                    />
                  )}
                  <div className="space-y-1 break-words">
                    <h2>
                      <Link
                        to="/umkm/$id"
                        params={{ id: business.id }}
                        className="focus-ring inline-flex min-h-[44px] max-w-full items-center font-bold text-action-text underline"
                      >
                        {business.name}
                      </Link>
                    </h2>
                    <p className="text-sm text-text-muted">
                      {t(`umkm.categories.${business.category}`)}
                    </p>
                    {business.description && (
                      <p className="line-clamp-2 text-sm">{business.description}</p>
                    )}
                    {business.delivers && (
                      <p className="text-sm text-text-muted">{t('umkm.delivery_yes')}</p>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          {directory.isFetchNextPageError && (
            <Alert variant="danger" title={t('umkm.load_failed')} />
          )}
          {directory.hasNextPage && (
            <Button
              variant="outline"
              disabled={directory.isFetchingNextPage}
              onClick={() => void directory.fetchNextPage()}
            >
              {t(directory.isFetchingNextPage ? 'common.loading' : 'umkm.more')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
