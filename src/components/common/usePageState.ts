import { useCallback, useState } from 'react';
import { DEFAULT_PAGE_SIZE, totalPages } from '@/lib/pagination';

/**
 * Page and page size for a server-paged list. The page returns to 1 whenever `resetKey` (the filters)
 * or the page size changes; `clampTo(total)` pulls it back when the list shrinks below the current page.
 */
export function usePageState(resetKey: string) {
  const [pageSize, setPageSizeState] = useState<number>(DEFAULT_PAGE_SIZE);
  const [current, setCurrent] = useState({ page: 1, key: resetKey });

  // The filters changed since the page was chosen: start over from page 1 and remember it, so going back
  // to an earlier filter does not bring the old page number back. (Setting state while rendering is the
  // supported way to adjust state to a changed input.)
  if (current.key !== resetKey) {
    setCurrent({ page: 1, key: resetKey });
  }
  const page = current.key === resetKey ? current.page : 1;

  const setPage = useCallback((next: number) => setCurrent({ page: next, key: resetKey }), [resetKey]);
  const setPageSize = useCallback(
    (size: number) => {
      setPageSizeState(size);
      setCurrent({ page: 1, key: resetKey });
    },
    [resetKey],
  );
  const clampTo = useCallback(
    (total: number) => {
      const last = totalPages(total, pageSize);
      if (page > last) setCurrent({ page: last, key: resetKey });
    },
    [page, pageSize, resetKey],
  );

  return { page, pageSize, setPage, setPageSize, clampTo };
}
