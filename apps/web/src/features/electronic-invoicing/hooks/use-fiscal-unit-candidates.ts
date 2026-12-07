import { useQuery } from '@tanstack/react-query';
import { getFiscalUnitCandidates } from '../services/fiscal-unit-candidates-api';

export function useFiscalUnitCandidates(search: string) {
  const normalizedSearch = search.trim();
  return useQuery({
    queryKey: ['electronic-invoicing', 'fiscal-unit-candidates', normalizedSearch],
    queryFn: ({ signal }) => getFiscalUnitCandidates(normalizedSearch, signal),
    enabled: normalizedSearch.length > 0,
    staleTime: 5 * 60_000,
  });
}
