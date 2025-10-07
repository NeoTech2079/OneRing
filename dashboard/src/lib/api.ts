import type {
  MCPServer,
  ServerFormData,
  ServerHealth,
  HealthSummary,
  ToolsResponse,
  AnalyticsSummary,
  ServerAnalytics,
  ToolUsage,
  ErrorAnalytics,
  PerformanceMetrics,
  LogEntry,
  LogFilters,
  LogsResponse,
  Secret,
  SecretFormData,
  ApiResponse,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE || '';

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('admin_token', token);
    } else {
      localStorage.removeItem('admin_token');
    }
  }

  getToken(): string | null {
    if (!this.token) {
      this.token = localStorage.getItem('admin_token');
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };

    if (token) {
      headers['X-Admin-Token'] = token;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        error: `HTTP ${response.status}: ${response.statusText}`,
      }));
      throw new Error(error.error || error.message || 'Request failed');
    }

    return response.json();
  }

  // Server Management
  async getServers(): Promise<MCPServer[]> {
    const response = await this.request<{ servers: MCPServer[] }>('/api/servers');
    return response.servers;
  }

  async getServer(name: string): Promise<MCPServer> {
    return this.request<MCPServer>(`/api/servers/${encodeURIComponent(name)}`);
  }

  async createServer(data: ServerFormData): Promise<MCPServer> {
    return this.request<MCPServer>('/api/servers', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        env_json: data.env ? JSON.stringify(data.env) : undefined,
      }),
    });
  }

  async updateServer(name: string, data: Partial<ServerFormData>): Promise<MCPServer> {
    return this.request<MCPServer>(`/api/servers/${encodeURIComponent(name)}`, {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        env_json: data.env ? JSON.stringify(data.env) : undefined,
      }),
    });
  }

  async deleteServer(name: string): Promise<void> {
    await this.request<void>(`/api/servers/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
  }

  async enableServer(name: string): Promise<MCPServer> {
    return this.request<MCPServer>(
      `/api/servers/${encodeURIComponent(name)}/enable`,
      {
        method: 'PATCH',
      }
    );
  }

  async disableServer(name: string): Promise<MCPServer> {
    return this.request<MCPServer>(
      `/api/servers/${encodeURIComponent(name)}/disable`,
      {
        method: 'PATCH',
      }
    );
  }

  // Health Monitoring
  async getHealthSummary(): Promise<HealthSummary> {
    return this.request<HealthSummary>('/api/health/summary');
  }

  async getServerHealth(name: string): Promise<ServerHealth> {
    return this.request<ServerHealth>(
      `/api/health/servers/${encodeURIComponent(name)}`
    );
  }

  async getAllServerHealth(): Promise<ServerHealth[]> {
    const response = await this.request<{ health: ServerHealth[] }>(
      '/api/health/servers'
    );
    return response.health;
  }

  // Tools
  async getTools(): Promise<ToolsResponse> {
    return this.request<ToolsResponse>('/mcp', {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    });
  }

  // Analytics
  async getAnalyticsSummary(): Promise<AnalyticsSummary> {
    return this.request<AnalyticsSummary>('/api/analytics/summary');
  }

  async getServerAnalytics(): Promise<ServerAnalytics[]> {
    const response = await this.request<{ servers: ServerAnalytics[] }>(
      '/api/analytics/servers'
    );
    return response.servers;
  }

  async getServerAnalyticsById(name: string): Promise<ServerAnalytics> {
    return this.request<ServerAnalytics>(
      `/api/analytics/servers/${encodeURIComponent(name)}`
    );
  }

  async getToolUsage(): Promise<ToolUsage[]> {
    const response = await this.request<{ tools: ToolUsage[] }>(
      '/api/analytics/tools'
    );
    return response.tools;
  }

  async getErrorAnalytics(): Promise<ErrorAnalytics[]> {
    const response = await this.request<{ errors: ErrorAnalytics[] }>(
      '/api/analytics/errors'
    );
    return response.errors;
  }

  async getPerformanceMetrics(hours = 24): Promise<PerformanceMetrics[]> {
    const response = await this.request<{ metrics: PerformanceMetrics[] }>(
      `/api/analytics/performance?hours=${hours}`
    );
    return response.metrics;
  }

  async cleanupAnalytics(days = 30): Promise<{ deleted: number }> {
    return this.request<{ deleted: number }>(
      `/api/analytics/cleanup?days=${days}`,
      {
        method: 'DELETE',
      }
    );
  }

  // Logs
  async getLogs(filters: LogFilters = {}): Promise<LogsResponse> {
    const params = new URLSearchParams();
    if (filters.server) params.append('server', filters.server);
    if (filters.method) params.append('method', filters.method);
    if (filters.status) params.append('status', filters.status);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);
    if (filters.page) params.append('page', String(filters.page));
    if (filters.limit) params.append('limit', String(filters.limit));

    return this.request<LogsResponse>(`/api/logs?${params.toString()}`);
  }

  async getLogById(id: string): Promise<LogEntry> {
    return this.request<LogEntry>(`/api/logs/${encodeURIComponent(id)}`);
  }

  createLogStream(
    filters: LogFilters = {},
    onLog: (log: LogEntry) => void,
    onError?: (error: Error) => void
  ): EventSource {
    const params = new URLSearchParams();
    if (filters.server) params.append('server', filters.server);
    if (filters.method) params.append('method', filters.method);
    if (filters.status) params.append('status', filters.status);

    const token = this.getToken();
    if (token) {
      params.append('token', token);
    }

    const eventSource = new EventSource(
      `${API_BASE}/api/logs/stream?${params.toString()}`
    );

    eventSource.onmessage = (event) => {
      try {
        const log = JSON.parse(event.data) as LogEntry;
        onLog(log);
      } catch (error) {
        console.error('Failed to parse log event:', error);
      }
    };

    eventSource.onerror = (error) => {
      console.error('Log stream error:', error);
      if (onError) {
        onError(new Error('Log stream connection failed'));
      }
    };

    return eventSource;
  }

  async exportLogs(filters: LogFilters = {}): Promise<Blob> {
    const params = new URLSearchParams();
    if (filters.server) params.append('server', filters.server);
    if (filters.method) params.append('method', filters.method);
    if (filters.status) params.append('status', filters.status);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);

    const token = this.getToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['X-Admin-Token'] = token;
    }

    const response = await fetch(
      `${API_BASE}/api/logs/export/csv?${params.toString()}`,
      { headers }
    );

    if (!response.ok) {
      throw new Error('Failed to export logs');
    }

    return response.blob();
  }

  // Secrets
  async getSecrets(): Promise<Secret[]> {
    const response = await this.request<{ secrets: Secret[] }>('/api/secrets');
    return response.secrets;
  }

  async getSecret(name: string): Promise<Secret> {
    return this.request<Secret>(`/api/secrets/${encodeURIComponent(name)}`);
  }

  async createSecret(data: SecretFormData): Promise<Secret> {
    return this.request<Secret>('/api/secrets', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateSecret(name: string, data: SecretFormData): Promise<Secret> {
    return this.request<Secret>(`/api/secrets/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteSecret(name: string): Promise<void> {
    await this.request<void>(`/api/secrets/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
  }

  async getSecretAuditLog(): Promise<unknown[]> {
    const response = await this.request<{ audit: unknown[] }>(
      '/api/secrets/audit/log'
    );
    return response.audit;
  }

  // Health Check
  async healthCheck(): Promise<{ status: string; service: string }> {
    return this.request<{ status: string; service: string }>('/health');
  }
}

export const apiClient = new ApiClient();
