import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { X } from 'lucide-react';
import { useCreateServer, useUpdateServer } from '@/hooks/useServers';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Label } from './ui/Label';
import type { MCPServer, ServerType } from '@/lib/types';

const serverSchema = z.object({
  name: z.string().min(1, 'Name is required').regex(/^[a-zA-Z0-9_-]+$/, 'Name must be alphanumeric with dashes or underscores'),
  type: z.enum(['http', 'stdio'] as const),
  url: z.string().url('Invalid URL').optional().or(z.literal('')),
  command: z.string().optional().or(z.literal('')),
  args: z.string().optional(),
  env: z.string().optional(),
}).refine((data) => {
  if (data.type === 'http') {
    return !!data.url;
  }
  if (data.type === 'stdio') {
    return !!data.command;
  }
  return true;
}, {
  message: 'URL required for HTTP servers, command required for STDIO servers',
  path: ['url'],
});

type ServerFormData = z.infer<typeof serverSchema>;

interface ServerFormProps {
  server?: MCPServer;
  onClose: () => void;
  onSuccess: () => void;
}

export function ServerForm({ server, onClose, onSuccess }: ServerFormProps) {
  const isEdit = !!server;
  const createServer = useCreateServer();
  const updateServer = useUpdateServer();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ServerFormData>({
    resolver: zodResolver(serverSchema),
    defaultValues: {
      name: server?.name || '',
      type: server?.type || 'http',
      url: server?.url || '',
      command: server?.command || '',
      args: server?.args ? server.args.join(' ') : '',
      env: server?.env_json ? JSON.stringify(server.env_json, null, 2) : '',
    },
  });

  const serverType = watch('type');

  useEffect(() => {
    if (serverType === 'http') {
      setValue('command', '');
      setValue('args', '');
    } else {
      setValue('url', '');
    }
  }, [serverType, setValue]);

  const onSubmit = async (data: ServerFormData) => {
    try {
      const payload = {
        name: data.name,
        type: data.type,
        url: data.type === 'http' ? data.url : undefined,
        command: data.type === 'stdio' ? data.command : undefined,
        args: data.args ? data.args.split(' ').filter(Boolean) : undefined,
        env: data.env ? JSON.parse(data.env) : undefined,
      };

      if (isEdit) {
        await updateServer.mutateAsync({ name: server.name, data: payload });
      } else {
        await createServer.mutateAsync(payload);
      }

      onSuccess();
      onClose();
    } catch (error) {
      console.error('Failed to save server:', error);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{isEdit ? 'Edit Server' : 'Add New Server'}</CardTitle>
              <CardDescription>
                {isEdit
                  ? 'Update server configuration'
                  : 'Configure a new MCP server'}
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="name">Server Name</Label>
              <Input
                id="name"
                {...register('name')}
                disabled={isEdit}
                placeholder="my-server"
              />
              {errors.name && (
                <p className="text-sm text-destructive mt-1">{errors.name.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="type">Server Type</Label>
              <select
                id="type"
                {...register('type')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="http">HTTP</option>
                <option value="stdio">STDIO</option>
              </select>
              {errors.type && (
                <p className="text-sm text-destructive mt-1">{errors.type.message}</p>
              )}
            </div>

            {serverType === 'http' && (
              <div>
                <Label htmlFor="url">URL</Label>
                <Input
                  id="url"
                  {...register('url')}
                  placeholder="http://localhost:3000"
                />
                {errors.url && (
                  <p className="text-sm text-destructive mt-1">{errors.url.message}</p>
                )}
              </div>
            )}

            {serverType === 'stdio' && (
              <>
                <div>
                  <Label htmlFor="command">Command</Label>
                  <Input
                    id="command"
                    {...register('command')}
                    placeholder="/usr/bin/mcp-server"
                  />
                  {errors.command && (
                    <p className="text-sm text-destructive mt-1">
                      {errors.command.message}
                    </p>
                  )}
                </div>

                <div>
                  <Label htmlFor="args">Arguments (space-separated)</Label>
                  <Input
                    id="args"
                    {...register('args')}
                    placeholder="--port 3000 --verbose"
                  />
                  {errors.args && (
                    <p className="text-sm text-destructive mt-1">{errors.args.message}</p>
                  )}
                </div>
              </>
            )}

            <div>
              <Label htmlFor="env">Environment Variables (JSON)</Label>
              <textarea
                id="env"
                {...register('env')}
                rows={4}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 font-mono"
                placeholder='{"API_KEY": "your-key"}'
              />
              {errors.env && (
                <p className="text-sm text-destructive mt-1">{errors.env.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createServer.isPending || updateServer.isPending}
              >
                {createServer.isPending || updateServer.isPending
                  ? 'Saving...'
                  : isEdit
                  ? 'Update Server'
                  : 'Add Server'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
