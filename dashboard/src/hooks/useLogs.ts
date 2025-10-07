import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import type { LogFilters } from '@/lib/types';

export function useLogs(filters: LogFilters = {}) {
  return useQuery({
    queryKey: ['logs', filters],
    queryFn: () => apiClient.getLogs(filters),
    refetchInterval: filters.page === 1 ? 5000 : undefined, // Auto-refresh first page
  });
}

export function useLogById(id: string) {
  return useQuery({
    queryKey: ['logs', id],
    queryFn: () => apiClient.getLogById(id),
    enabled: !!id,
  });
}
