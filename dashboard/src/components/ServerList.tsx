import { useState } from 'react';
import { Plus, Power, PowerOff, Edit, Trash2 } from 'lucide-react';
import { useServers, useToggleServer, useDeleteServer } from '@/hooks/useServers';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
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
import type { MCPServer } from '@/lib/types';

interface ServerListProps {
  onAdd: () => void;
  onEdit: (server: MCPServer) => void;
}

export function ServerList({ onAdd, onEdit }: ServerListProps) {
  const { data: servers, isLoading, error } = useServers();
  const toggleServer = useToggleServer();
  const deleteServer = useDeleteServer();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const handleToggle = async (server: MCPServer) => {
    try {
      await toggleServer.mutateAsync({
        name: server.name,
        enabled: !server.enabled,
      });
    } catch (error) {
      console.error('Failed to toggle server:', error);
    }
  };

  const handleDelete = async (name: string) => {
    if (deleteConfirm !== name) {
      setDeleteConfirm(name);
      setTimeout(() => setDeleteConfirm(null), 3000);
      return;
    }

    try {
      await deleteServer.mutateAsync(name);
      setDeleteConfirm(null);
    } catch (error) {
      console.error('Failed to delete server:', error);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <LoadingSpinner message="Loading servers..." />
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center text-destructive">
            Error loading servers: {error.message}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>MCP Servers</CardTitle>
            <CardDescription>
              Manage your Model Context Protocol servers
            </CardDescription>
          </div>
          <Button onClick={onAdd}>
            <Plus className="h-4 w-4" />
            Add Server
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {!servers || servers.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground mb-4">No servers configured yet</p>
            <Button onClick={onAdd}>
              <Plus className="h-4 w-4" />
              Add Your First Server
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Endpoint</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {servers.map((server) => (
                <TableRow key={server.name}>
                  <TableCell className="font-medium">{server.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{server.type.toUpperCase()}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={server.enabled ? 'success' : 'secondary'}>
                      {server.enabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-xs truncate">
                    {server.type === 'http'
                      ? server.url
                      : server.command}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(server.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleToggle(server)}
                        disabled={toggleServer.isPending}
                      >
                        {server.enabled ? (
                          <PowerOff className="h-4 w-4" />
                        ) : (
                          <Power className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onEdit(server)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(server.name)}
                        disabled={deleteServer.isPending}
                      >
                        <Trash2
                          className={`h-4 w-4 ${
                            deleteConfirm === server.name ? 'text-destructive' : ''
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
