import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';

export function useAnalyticsSummary() {
  return useQuery({
    queryKey: ['analytics', 'summary'],
    queryFn: () => apiClient.getAnalyticsSummary(),
    refetchInterval: 60000, // Refetch every minute
  });
}

export function useServerAnalytics() {
  return useQuery({
    queryKey: ['analytics', 'servers'],
    queryFn: () => apiClient.getServerAnalytics(),
    refetchInterval: 60000,
  });
}

export function useToolUsage() {
  return useQuery({
    queryKey: ['analytics', 'tools'],
    queryFn: () => apiClient.getToolUsage(),
    refetchInterval: 60000,
  });
}

export function useErrorAnalytics() {
  return useQuery({
    queryKey: ['analytics', 'errors'],
    queryFn: () => apiClient.getErrorAnalytics(),
    refetchInterval: 60000,
  });
}

export function usePerformanceMetrics(hours = 24) {
  return useQuery({
    queryKey: ['analytics', 'performance', hours],
    queryFn: () => apiClient.getPerformanceMetrics(hours),
    refetchInterval: 60000,
  });
}
