// src/hooks/useCacti.ts
// Fetches paginated cactus list from the real API.
// Replaces the old mock-based version entirely.

import { useCallback, useEffect, useRef, useState } from 'react';
import { cactusService } from '../services/cactusService';
import type { CactusListItem, PagedResult } from '../types';

interface UseCactiOptions {
  page:        number;
  pageSize?:   number;
  categoryId?: number;
  search?:     string;   // client-side filter on top of DB results
}

interface UseCactiResult {
  data:    PagedResult<CactusListItem> | null;
  loading: boolean;
  error:   string | null;
  refetch: () => void;
}

export function useCacti({
  page,
  pageSize   = 12,
  categoryId,
  search     = '',
}: UseCactiOptions): UseCactiResult {
  const [data,    setData]    = useState<PagedResult<CactusListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  // Track the latest request so stale responses are ignored
  const reqId = useRef(0);

  const load = useCallback(async () => {
    reqId.current += 1;
    const thisReq = reqId.current;

    setLoading(true);
    setError(null);

    try {
      const result = await cactusService.getAll(page, pageSize, categoryId);

      // Discard if a newer request has already fired
      if (thisReq !== reqId.current) return;

      // Apply optional client-side search filter on top
      if (search.trim()) {
        const q = search.toLowerCase();
        result.items = result.items.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.categoryName.toLowerCase().includes(q) ||
            (c.description ?? '').toLowerCase().includes(q),
        );
      }

      setData(result);
    } catch (err) {
      if (thisReq !== reqId.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load cacti.');
    } finally {
      if (thisReq === reqId.current) setLoading(false);
    }
  }, [page, pageSize, categoryId, search]);

  useEffect(() => { load(); }, [load]);

  return { data, loading, error, refetch: load };
}
