import { useState } from 'react';
import { ServerList } from '@/components/ServerList';
import { ServerForm } from '@/components/ServerForm';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import type { MCPServer } from '@/lib/types';

export function ServersPage() {
  const [showForm, setShowForm] = useState(false);
  const [editingServer, setEditingServer] = useState<MCPServer | undefined>(undefined);

  const handleAdd = () => {
    setEditingServer(undefined);
    setShowForm(true);
  };

  const handleEdit = (server: MCPServer) => {
    setEditingServer(server);
    setShowForm(true);
  };

  const handleClose = () => {
    setShowForm(false);
    setEditingServer(undefined);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">MCP Servers</h1>
        <p className="text-muted-foreground mt-2">
          Manage your Model Context Protocol servers
        </p>
      </div>

      <ServerList onAdd={handleAdd} onEdit={handleEdit} />

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent onClose={handleClose}>
          <ServerForm server={editingServer} onClose={handleClose} onSuccess={handleClose} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
