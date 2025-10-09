/**
 * Type definitions for the monitoring and alerting system
 */

/**
 * Alert severity levels
 */
export enum AlertSeverity {
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
  CRITICAL = 'critical',
}

/**
 * Alert status lifecycle
 */
export enum AlertStatus {
  TRIGGERED = 'triggered',
  ACKNOWLEDGED = 'acknowledged',
  RESOLVED = 'resolved',
}

/**
 * Alert rule types
 */
export enum AlertRuleType {
  HEALTH_CHECK_FAILURE = 'health_check_failure',
  ERROR_RATE = 'error_rate',
  RESPONSE_TIME = 'response_time',
  RESOURCE_USAGE = 'resource_usage',
  PLUGIN_FAILURE = 'plugin_failure',
  CUSTOM = 'custom',
}

/**
 * Notification channel types
 */
export enum ChannelType {
  EMAIL = 'email',
  SLACK = 'slack',
  DISCORD = 'discord',
  WEBHOOK = 'webhook',
}

/**
 * Alert rule condition operators
 */
export enum ConditionOperator {
  GREATER_THAN = 'gt',
  GREATER_THAN_OR_EQUAL = 'gte',
  LESS_THAN = 'lt',
  LESS_THAN_OR_EQUAL = 'lte',
  EQUAL = 'eq',
  NOT_EQUAL = 'neq',
}

/**
 * Alert rule configuration
 */
export interface AlertRule {
  id: string;
  name: string;
  description?: string;
  type: AlertRuleType;
  severity: AlertSeverity;
  enabled: boolean;

  // Condition configuration
  condition: {
    operator: ConditionOperator;
    threshold: number;
    timeWindowMs?: number; // Time window for rate-based rules
    consecutiveFailures?: number; // Number of consecutive failures
  };

  // Target configuration
  target?: {
    serverName?: string; // Specific server or '*' for all
    metric?: string; // Specific metric name
    plugin?: string; // Specific plugin name
  };

  // Notification configuration
  channels: string[]; // Channel IDs to notify
  cooldownMs: number; // Cooldown period between alerts

  // Metadata
  createdAt: string;
  updatedAt: string;
  lastTriggeredAt?: string;
}

/**
 * Alert instance
 */
export interface Alert {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: AlertSeverity;
  status: AlertStatus;

  // Alert details
  title: string;
  message: string;
  context: Record<string, any>; // Additional context data

  // Lifecycle timestamps
  triggeredAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  resolvedAt?: string;

  // Notification tracking
  notificationsSent: number;
  notificationsFailed: number;
  lastNotificationAt?: string;
}

/**
 * Notification channel configuration
 */
export interface ChannelConfig {
  id: string;
  name: string;
  type: ChannelType;
  enabled: boolean;

  // Type-specific configuration
  config: EmailChannelConfig | SlackChannelConfig | DiscordChannelConfig | WebhookChannelConfig;

  // Retry configuration
  retryAttempts?: number;
  retryDelayMs?: number;

  createdAt: string;
  updatedAt: string;
}

/**
 * Email channel configuration
 */
export interface EmailChannelConfig {
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    auth: {
      user: string;
      pass: string;
    };
  };
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
}

/**
 * Slack channel configuration
 */
export interface SlackChannelConfig {
  webhookUrl: string;
  channel?: string; // Override default channel
  username?: string;
  iconEmoji?: string;
}

/**
 * Discord channel configuration
 */
export interface DiscordChannelConfig {
  webhookUrl: string;
  username?: string;
  avatarUrl?: string;
}

/**
 * Generic webhook channel configuration
 */
export interface WebhookChannelConfig {
  url: string;
  method: 'POST' | 'PUT' | 'PATCH';
  headers?: Record<string, string>;
  authType?: 'none' | 'bearer' | 'basic';
  authToken?: string;
  authUsername?: string;
  authPassword?: string;
}

/**
 * Notification result
 */
export interface NotificationResult {
  success: boolean;
  channelId: string;
  channelName: string;
  error?: string;
  sentAt: string;
  attempts: number;
}

/**
 * Alert evaluation context
 */
export interface AlertEvaluationContext {
  // Health check context
  healthCheck?: {
    serverName: string;
    healthy: boolean;
    consecutiveFailures: number;
    lastError?: string;
  };

  // Error rate context
  errorRate?: {
    serverName?: string;
    rate: number;
    totalRequests: number;
    failedRequests: number;
    timeWindowMs: number;
  };

  // Response time context
  responseTime?: {
    serverName?: string;
    averageMs: number;
    p95Ms?: number;
    p99Ms?: number;
    timeWindowMs: number;
  };

  // Resource usage context
  resourceUsage?: {
    metric: string;
    value: number;
    unit: string;
  };

  // Plugin failure context
  pluginFailure?: {
    pluginName: string;
    error: string;
    timestamp: string;
  };

  // Custom context
  custom?: Record<string, any>;
}

/**
 * Metrics snapshot for Prometheus
 */
export interface MetricsSnapshot {
  timestamp: string;
  metrics: {
    // HTTP metrics
    httpRequestsTotal: Record<string, number>;
    httpRequestDurationMs: Record<string, number>;

    // MCP metrics
    mcpRequestsTotal: Record<string, number>;
    mcpRequestDurationMs: Record<string, number>;
    mcpToolInvocations: Record<string, number>;

    // Health metrics
    healthCheckStatus: Record<string, number>;
    healthCheckConsecutiveFailures: Record<string, number>;

    // WebSocket metrics
    websocketConnectionsActive: number;
    websocketMessagesTotal: number;

    // Plugin metrics
    pluginExecutionDurationMs: Record<string, number>;
    pluginExecutionErrors: Record<string, number>;

    // System metrics
    systemUptimeSeconds: number;
    activeServersTotal: number;

    // Error metrics
    errorsTotal: Record<string, number>;
  };
}

/**
 * Alert aggregation key
 * Used for deduplicating similar alerts
 */
export interface AlertAggregationKey {
  ruleId: string;
  serverName?: string;
  metric?: string;
  plugin?: string;
}

/**
 * Alert cooldown tracking
 */
export interface AlertCooldown {
  ruleId: string;
  key: string; // Serialized aggregation key
  lastTriggeredAt: string;
  expiresAt: string;
}

/**
 * Database schema for alerts
 */
export interface AlertRecord {
  id: string;
  rule_id: string;
  rule_name: string;
  severity: string;
  status: string;
  title: string;
  message: string;
  context: string; // JSON
  triggered_at: string;
  acknowledged_at?: string;
  acknowledged_by?: string;
  resolved_at?: string;
  notifications_sent: number;
  notifications_failed: number;
  last_notification_at?: string;
}

/**
 * Database schema for alert rules
 */
export interface AlertRuleRecord {
  id: string;
  name: string;
  description?: string;
  type: string;
  severity: string;
  enabled: number; // SQLite boolean
  condition: string; // JSON
  target?: string; // JSON
  channels: string; // JSON array
  cooldown_ms: number;
  created_at: string;
  updated_at: string;
  last_triggered_at?: string;
}

/**
 * Database schema for alert state tracking
 */
export interface AlertStateRecord {
  rule_id: string;
  aggregation_key: string;
  last_triggered_at: string;
  cooldown_expires_at: string;
}
