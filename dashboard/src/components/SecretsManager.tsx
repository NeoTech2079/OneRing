import { useState } from 'react';
import { Plus, Edit, Trash2, Key, Eye, EyeOff } from 'lucide-react';
import { useSecrets, useCreateSecret, useUpdateSecret, useDeleteSecret } from '@/hooks/useSecrets';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Label } from './ui/Label';
import { Badge } from './ui/Badge';
import { LoadingSpinner } from './ui/Spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/Table';
import { formatDate } from '@/lib/utils';
import type { Secret } from '@/lib/types';

export function SecretsManager() {
  const { data: secrets, isLoading, error } = useSecrets();
  const createSecret = useCreateSecret();
  const updateSecret = useUpdateSecret();
  const deleteSecret = useDeleteSecret();

  const [showForm, setShowForm] = useState(false);
  const [editingSecret, setEditingSecret] = useState<Secret | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [showValue, setShowValue] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    value: '',
    description: '',
  });

  const handleOpenForm = (secret?: Secret) => {
    if (secret) {
      setEditingSecret(secret);
      setFormData({
        name: secret.name,
        value: '',
        description: secret.description || '',
      });
    } else {
      setEditingSecret(null);
      setFormData({ name: '', value: '', description: '' });
    }
    setShowForm(true);
    setShowValue(false);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingSecret(null);
    setFormData({ name: '', value: '', description: '' });
    setShowValue(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.value) {
      return;
    }

    try {
      if (editingSecret) {
        await updateSecret.mutateAsync({
          name: editingSecret.name,
          data: formData,
        });
      } else {
        await createSecret.mutateAsync(formData);
      }
      handleCloseForm();
    } catch (error) {
      console.error('Failed to save secret:', error);
    }
  };

  const handleDelete = async (name: string) => {
    if (deleteConfirm !== name) {
      setDeleteConfirm(name);
      setTimeout(() => setDeleteConfirm(null), 3000);
      return;
    }

    try {
      await deleteSecret.mutateAsync(name);
      setDeleteConfirm(null);
    } catch (error) {
      console.error('Failed to delete secret:', error);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <LoadingSpinner message="Loading secrets..." />
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center text-destructive">
            Error loading secrets: {error.message}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (showForm) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{editingSecret ? 'Update Secret' : 'Add New Secret'}</CardTitle>
          <CardDescription>
            {editingSecret ? 'Update secret value and description' : 'Create a new secret'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="name">Secret Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                disabled={!!editingSecret}
                placeholder="API_KEY"
                required
              />
            </div>

            <div>
              <Label htmlFor="value">Secret Value</Label>
              <div className="relative">
                <Input
                  id="value"
                  type={showValue ? 'text' : 'password'}
                  value={formData.value}
                  onChange={(e) => setFormData({ ...formData, value: e.target.value })}
                  placeholder="Enter secret value..."
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowValue(!showValue)}
                  className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                >
                  {showValue ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="description">Description (optional)</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Description of this secret..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={handleCloseForm}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createSecret.isPending || updateSecret.isPending}
              >
                {createSecret.isPending || updateSecret.isPending
                  ? 'Saving...'
                  : editingSecret
                  ? 'Update Secret'
                  : 'Add Secret'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Secrets Management</CardTitle>
            <CardDescription>
              Manage environment secrets for MCP servers
            </CardDescription>
          </div>
          <Button onClick={() => handleOpenForm()}>
            <Plus className="h-4 w-4" />
            Add Secret
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {!secrets || secrets.length === 0 ? (
          <div className="text-center py-12">
            <Key className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-4">No secrets configured yet</p>
            <Button onClick={() => handleOpenForm()}>
              <Plus className="h-4 w-4" />
              Add Your First Secret
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Last Updated</TableHead>
                <TableHead>Rotated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {secrets.map((secret) => (
                <TableRow key={secret.name}>
                  <TableCell className="font-medium font-mono">{secret.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {secret.description || '-'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(secret.created_at)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(secret.updated_at)}
                  </TableCell>
                  <TableCell>
                    {secret.rotated_at ? (
                      <Badge variant="success">{formatDate(secret.rotated_at)}</Badge>
                    ) : (
                      <span className="text-muted-foreground">Never</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenForm(secret)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(secret.name)}
                        disabled={deleteSecret.isPending}
                      >
                        <Trash2
                          className={`h-4 w-4 ${
                            deleteConfirm === secret.name ? 'text-destructive' : ''
                          }`}
                        />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
