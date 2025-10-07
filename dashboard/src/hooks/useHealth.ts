import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';

export function useHealthSummary() {
  return useQuery({
    queryKey: ['health', 'summary'],
    queryFn: () => apiClient.getHealthSummary(),
    refetchInterval: 30000, // Refetch every 30 seconds
  });
}

export function useServerHealth(name: string) {
  return useQuery({
    queryKey: ['health', 'servers', name],
    queryFn: () => apiClient.getServerHealth(name),
    enabled: !!name,
    refetchInterval: 30000,
  });
}

export function useAllServerHealth() {
  return useQuery({
    queryKey: ['health', 'servers'],
    queryFn: () => apiClient.getAllServerHealth(),
    refetchInterval: 30000,
  });
}
