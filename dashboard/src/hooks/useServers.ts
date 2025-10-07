import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import type { ServerFormData } from '@/lib/types';

export function useServers() {
  return useQuery({
    queryKey: ['servers'],
    queryFn: () => apiClient.getServers(),
    refetchInterval: 30000, // Refetch every 30 seconds
  });
}

export function useServer(name: string) {
  return useQuery({
    queryKey: ['servers', name],
    queryFn: () => apiClient.getServer(name),
    enabled: !!name,
  });
}

export function useCreateServer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: ServerFormData) => apiClient.createServer(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
    },
  });
}

export function useUpdateServer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      name,
      data,
    }: {
      name: string;
      data: Partial<ServerFormData>;
    }) => apiClient.updateServer(name, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
      queryClient.invalidateQueries({ queryKey: ['servers', variables.name] });
    },
  });
}

export function useDeleteServer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => apiClient.deleteServer(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
    },
  });
}

export function useToggleServer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ name, enabled }: { name: string; enabled: boolean }) =>
      enabled ? apiClient.enableServer(name) : apiClient.disableServer(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
    },
  });
}
