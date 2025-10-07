// Server Types
export type ServerType = 'http' | 'stdio';

export interface MCPServer {
  name: string;
  type: ServerType;
  url?: string;
  command?: string;
  args?: string[];
  env_json?: Record<string, string>;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface ServerFormData {
  name: string;
  type: ServerType;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
}

// Health Types
export interface ServerHealth {
  name: string;
  status: 'online' | 'offline' | 'error';
  lastCheck: string;
  uptime?: number;
  consecutiveFailures: number;
  lastError?: string;
}

export interface HealthSummary {
  totalServers: number;
  onlineServers: number;
  offlineServers: number;
  errorServers: number;
  lastUpdate: string;
}

// Tool Types
export interface MCPTool {
  name: string;
  description?: string;
  inputSchema?: {
    type: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolsResponse {
  tools: MCPTool[];
}

// Analytics Types
export interface AnalyticsSummary {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  averageLatency: number;
  requestsLast24h: number;
  errorRate: number;
}

export interface ServerAnalytics {
  serverName: string;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  averageLatency: number;
  lastRequest?: string;
}

export interface ToolUsage {
  toolName: string;
  serverName: string;
  callCount: number;
  successCount: number;
  errorCount: number;
  averageLatency: number;
}

export interface ErrorAnalytics {
  errorType: string;
  count: number;
  lastOccurrence: string;
  affectedServers: string[];
}

export interface PerformanceMetrics {
  timestamp: string;
  requestCount: number;
  averageLatency: number;
  errorRate: number;
}

// Log Types
export interface LogEntry {
  id: string;
  timestamp: string;
  server_name: string;
  method: string;
  tool_name?: string;
  status: 'success' | 'error';
  latency_ms: number;
  error_message?: string;
  request_id?: string;
}

export interface LogFilters {
  server?: string;
  method?: string;
  status?: 'success' | 'error';
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface LogsResponse {
  logs: LogEntry[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// Secret Types
export interface Secret {
  name: string;
  description?: string;
  created_at: string;
  updated_at: string;
  rotated_at?: string;
}

export interface SecretFormData {
  name: string;
  value: string;
  description?: string;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Auth Types
export interface AuthContextType {
  token: string | null;
  setToken: (token: string | null) => void;
  isAuthenticated: boolean;
  logout: () => void;
}
