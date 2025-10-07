import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import type { SecretFormData } from '@/lib/types';

export function useSecrets() {
  return useQuery({
    queryKey: ['secrets'],
    queryFn: () => apiClient.getSecrets(),
  });
}

export function useSecret(name: string) {
  return useQuery({
    queryKey: ['secrets', name],
    queryFn: () => apiClient.getSecret(name),
    enabled: !!name,
  });
}

export function useCreateSecret() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: SecretFormData) => apiClient.createSecret(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['secrets'] });
    },
  });
}

export function useUpdateSecret() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ name, data }: { name: string; data: SecretFormData }) =>
      apiClient.updateSecret(name, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['secrets'] });
      queryClient.invalidateQueries({ queryKey: ['secrets', variables.name] });
    },
  });
}

export function useDeleteSecret() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => apiClient.deleteSecret(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['secrets'] });
    },
  });
}

export function useSecretAuditLog() {
  return useQuery({
    queryKey: ['secrets', 'audit'],
    queryFn: () => apiClient.getSecretAuditLog(),
  });
}
