import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Package } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Input } from './ui/Input';
import { Badge } from './ui/Badge';
import { LoadingSpinner } from './ui/Spinner';

export function ToolBrowser() {
  const [searchTerm, setSearchTerm] = useState('');
  const { data: toolsData, isLoading, error } = useQuery({
    queryKey: ['tools'],
    queryFn: () => apiClient.getTools(),
  });

  const tools = useMemo(() => {
    if (!toolsData?.tools) return [];

    if (!searchTerm) return toolsData.tools;

    const term = searchTerm.toLowerCase();
    return toolsData.tools.filter(
      (tool) =>
        tool.name.toLowerCase().includes(term) ||
        tool.description?.toLowerCase().includes(term)
    );
  }, [toolsData, searchTerm]);

  if (isLoading) {
    return (
      <Card>
        <LoadingSpinner message="Loading tools..." />
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center text-destructive">
            Error loading tools: {error.message}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Available Tools</CardTitle>
              <CardDescription>
                Browse all tools from enabled MCP servers
              </CardDescription>
            </div>
            <Badge variant="secondary">{tools.length} tools</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="relative mb-6">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tools..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          {tools.length === 0 ? (
            <div className="text-center py-12">
              <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                {searchTerm ? 'No tools match your search' : 'No tools available'}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => {
                const serverName = tool.name.split('.')[0] || 'unknown';
                const toolName = tool.name.split('.').slice(1).join('.') || tool.name;

                return (
                  <Card key={tool.name} className="hover:bg-accent/50 transition-colors">
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-base font-medium break-all">
                          {toolName}
                        </CardTitle>
                        <Badge variant="outline" className="shrink-0">
                          {serverName}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {tool.description && (
                        <p className="text-sm text-muted-foreground line-clamp-3">
                          {tool.description}
                        </p>
                      )}
                      {tool.inputSchema?.properties && (
                        <div className="mt-3 pt-3 border-t">
                          <p className="text-xs font-medium text-muted-foreground mb-1">
                            Parameters:
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {Object.keys(tool.inputSchema.properties).map((param) => (
                              <Badge key={param} variant="secondary" className="text-xs">
                                {param}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
