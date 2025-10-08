import { SecretsManager } from '@/components/SecretsManager';

export function SecretsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Secrets Management</h1>
        <p className="text-muted-foreground mt-2">
          Securely manage environment variables and secrets
        </p>
      </div>

      <SecretsManager />
    </div>
  );
}
