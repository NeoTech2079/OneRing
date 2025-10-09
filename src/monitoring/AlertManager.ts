import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import {
  Alert,
  AlertRule,
  AlertStatus,
  AlertEvaluationContext,
  AlertAggregationKey,
  ChannelConfig,
  ChannelType,
  NotificationResult,
} from './types';
import { getDatabase } from '../db';
import { getAlertRulesEngine } from './AlertRules';
import { BaseChannel } from './channels/BaseChannel';
import { EmailChannel } from './channels/EmailChannel';
import { SlackChannel } from './channels/SlackChannel';
import { DiscordChannel } from './channels/DiscordChannel';
import { WebhookChannel } from './channels/WebhookChannel';
import { getMetricsCollector } from './MetricsCollector';

/**
 * Alert Manager
 * Manages alert lifecycle, deduplication, cooldowns, and notifications
 */
export class AlertManager extends EventEmitter {
  private channels: Map<string, BaseChannel> = new Map();
  private cooldownMs: number = 300000; // Default 5 minutes

  constructor() {
    super();
  }

  /**
   * Register a notification channel
   */
  public registerChannel(config: ChannelConfig): void {
    let channel: BaseChannel;

    try {
      switch (config.type) {
        case ChannelType.EMAIL:
          channel = new EmailChannel(config);
          break;

        case ChannelType.SLACK:
          channel = new SlackChannel(config);
          break;

        case ChannelType.DISCORD:
          channel = new DiscordChannel(config);
          break;

        case ChannelType.WEBHOOK:
          channel = new WebhookChannel(config);
          break;

        default:
          throw new Error(`Unknown channel type: ${config.type}`);
      }

      this.channels.set(config.id, channel);
      console.log(`[AlertManager] Registered ${config.type} channel: ${config.name}`);
    } catch (error: any) {
      console.error(`[AlertManager] Failed to register channel ${config.name}:`, error.message);
      throw error;
    }
  }

  /**
   * Unregister a notification channel
   */
  public unregisterChannel(channelId: string): void {
    this.channels.delete(channelId);
    console.log(`[AlertManager] Unregistered channel: ${channelId}`);
  }

  /**
   * Evaluate context and trigger alerts if needed
   */
  public async evaluateAndTrigger(context: AlertEvaluationContext): Promise<Alert[]> {
    const rulesEngine = getAlertRulesEngine();
    const triggeredRules = rulesEngine.evaluate(context);
    const triggeredAlerts: Alert[] = [];

    for (const rule of triggeredRules) {
      // Check cooldown
      if (this.isInCooldown(rule, context)) {
        console.log(`[AlertManager] Rule "${rule.name}" is in cooldown, skipping`);
        continue;
      }

      // Create and trigger alert
      const alert = this.createAlert(rule, context);
      await this.triggerAlert(alert, rule);

      triggeredAlerts.push(alert);

      // Update cooldown
      this.updateCooldown(rule, context);

      // Update rule last triggered
      rulesEngine.updateLastTriggered(rule.id);

      // Record metric
      const metrics = getMetricsCollector();
      metrics.recordAlertTriggered(rule.name, rule.severity);
    }

    return triggeredAlerts;
  }

  /**
   * Create alert from rule and context
   */
  private createAlert(rule: AlertRule, context: AlertEvaluationContext): Alert {
    const alert: Alert = {
      id: randomUUID(),
      ruleId: rule.id,
      ruleName: rule.name,
      severity: rule.severity,
      status: AlertStatus.TRIGGERED,
      title: this.generateAlertTitle(rule, context),
      message: this.generateAlertMessage(rule, context),
      context: this.extractAlertContext(context),
      triggeredAt: new Date().toISOString(),
      notificationsSent: 0,
      notificationsFailed: 0,
    };

    return alert;
  }

  /**
   * Generate alert title from rule and context
   */
  private generateAlertTitle(rule: AlertRule, context: AlertEvaluationContext): string {
    const parts: string[] = [rule.name];

    if (context.healthCheck) {
      parts.push(`- Server ${context.healthCheck.serverName}`);
    } else if (context.errorRate?.serverName) {
      parts.push(`- Server ${context.errorRate.serverName}`);
    } else if (context.responseTime?.serverName) {
      parts.push(`- Server ${context.responseTime.serverName}`);
    } else if (context.pluginFailure) {
      parts.push(`- Plugin ${context.pluginFailure.pluginName}`);
    }

    return parts.join(' ');
  }

  /**
   * Generate alert message from rule and context
   */
  private generateAlertMessage(rule: AlertRule, context: AlertEvaluationContext): string {
    if (context.healthCheck) {
      return `Health check failed for server "${context.healthCheck.serverName}" with ${context.healthCheck.consecutiveFailures} consecutive failures. Error: ${context.healthCheck.lastError || 'Unknown'}`;
    }

    if (context.errorRate) {
      return `Error rate of ${context.errorRate.rate.toFixed(2)}% exceeds threshold of ${rule.condition.threshold}% for ${context.errorRate.serverName || 'all servers'}. ${context.errorRate.failedRequests} out of ${context.errorRate.totalRequests} requests failed.`;
    }

    if (context.responseTime) {
      return `Average response time of ${context.responseTime.averageMs.toFixed(0)}ms exceeds threshold of ${rule.condition.threshold}ms for ${context.responseTime.serverName || 'all servers'}.`;
    }

    if (context.resourceUsage) {
      return `Resource usage for ${context.resourceUsage.metric} is ${context.resourceUsage.value}${context.resourceUsage.unit}, exceeding threshold of ${rule.condition.threshold}${context.resourceUsage.unit}.`;
    }

    if (context.pluginFailure) {
      return `Plugin "${context.pluginFailure.pluginName}" failed with error: ${context.pluginFailure.error}`;
    }

    if (context.custom) {
      return context.custom.message || `Custom alert condition met for rule "${rule.name}"`;
    }

    return `Alert triggered for rule "${rule.name}"`;
  }

  /**
   * Extract context for alert storage
   */
  private extractAlertContext(context: AlertEvaluationContext): Record<string, any> {
    const extracted: Record<string, any> = {};

    if (context.healthCheck) {
      extracted.healthCheck = context.healthCheck;
    }

    if (context.errorRate) {
      extracted.errorRate = context.errorRate;
    }

    if (context.responseTime) {
      extracted.responseTime = context.responseTime;
    }

    if (context.resourceUsage) {
      extracted.resourceUsage = context.resourceUsage;
    }

    if (context.pluginFailure) {
      extracted.pluginFailure = context.pluginFailure;
    }

    if (context.custom) {
      extracted.custom = context.custom;
    }

    return extracted;
  }

  /**
   * Trigger alert and send notifications
   */
  private async triggerAlert(alert: Alert, rule: AlertRule): Promise<void> {
    // Save to database
    this.saveAlert(alert);

    // Emit event
    this.emit('alertTriggered', alert);

    // Send notifications
    const notificationResults = await this.sendNotifications(alert, rule.channels);

    // Update alert with notification results
    alert.notificationsSent = notificationResults.filter((r) => r.success).length;
    alert.notificationsFailed = notificationResults.filter((r) => !r.success).length;
    alert.lastNotificationAt = new Date().toISOString();

    // Update in database
    this.updateAlert(alert);

    // Broadcast via WebSocket
    try {
      const { broadcastEvent } = require('../websocket');
      broadcastEvent('alert:triggered', alert);
    } catch (error) {
      // Silently fail if WebSocket not available
    }

    console.log(
      `[AlertManager] Alert triggered: ${alert.title} (Notifications sent: ${alert.notificationsSent}, failed: ${alert.notificationsFailed})`
    );
  }

  /**
   * Send notifications to all configured channels
   */
  private async sendNotifications(
    alert: Alert,
    channelIds: string[]
  ): Promise<NotificationResult[]> {
    const results: NotificationResult[] = [];

    for (const channelId of channelIds) {
      const channel = this.channels.get(channelId);

      if (!channel) {
        console.warn(`[AlertManager] Channel ${channelId} not found`);
        results.push({
          success: false,
          channelId,
          channelName: 'unknown',
          error: 'Channel not found',
          sentAt: new Date().toISOString(),
          attempts: 0,
        });
        continue;
      }

      try {
        const result = await channel.send(alert);
        results.push(result);
      } catch (error: any) {
        console.error(`[AlertManager] Error sending to channel ${channelId}:`, error.message);
        results.push({
          success: false,
          channelId,
          channelName: channel.getName(),
          error: error.message,
          sentAt: new Date().toISOString(),
          attempts: 0,
        });
      }
    }

    return results;
  }

  /**
   * Check if alert is in cooldown
   */
  private isInCooldown(rule: AlertRule, context: AlertEvaluationContext): boolean {
    const db = getDatabase();
    const aggregationKey = this.generateAggregationKey(rule, context);
    const keyString = JSON.stringify(aggregationKey);

    const row = db
      .prepare('SELECT * FROM alert_state WHERE rule_id = ? AND aggregation_key = ?')
      .get(rule.id, keyString) as any;

    if (!row) {
      return false;
    }

    const expiresAt = new Date(row.cooldown_expires_at);
    const now = new Date();

    return now < expiresAt;
  }

  /**
   * Update cooldown state
   */
  private updateCooldown(rule: AlertRule, context: AlertEvaluationContext): void {
    const db = getDatabase();
    const aggregationKey = this.generateAggregationKey(rule, context);
    const keyString = JSON.stringify(aggregationKey);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + rule.cooldownMs);

    db.prepare(`
      INSERT OR REPLACE INTO alert_state (rule_id, aggregation_key, last_triggered_at, cooldown_expires_at)
      VALUES (?, ?, ?, ?)
    `).run(rule.id, keyString, now.toISOString(), expiresAt.toISOString());
  }

  /**
   * Generate aggregation key for deduplication
   */
  private generateAggregationKey(
    rule: AlertRule,
    context: AlertEvaluationContext
  ): AlertAggregationKey {
    const key: AlertAggregationKey = {
      ruleId: rule.id,
    };

    if (context.healthCheck) {
      key.serverName = context.healthCheck.serverName;
    } else if (context.errorRate?.serverName) {
      key.serverName = context.errorRate.serverName;
    } else if (context.responseTime?.serverName) {
      key.serverName = context.responseTime.serverName;
    }

    if (context.resourceUsage) {
      key.metric = context.resourceUsage.metric;
    }

    if (context.pluginFailure) {
      key.plugin = context.pluginFailure.pluginName;
    }

    return key;
  }

  /**
   * Save alert to database
   */
  private saveAlert(alert: Alert): void {
    const db = getDatabase();

    db.prepare(`
      INSERT INTO alert_history (
        id, rule_id, rule_name, severity, status, title, message, context,
        triggered_at, notifications_sent, notifications_failed, last_notification_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      alert.id,
      alert.ruleId,
      alert.ruleName,
      alert.severity,
      alert.status,
      alert.title,
      alert.message,
      JSON.stringify(alert.context),
      alert.triggeredAt,
      alert.notificationsSent,
      alert.notificationsFailed,
      alert.lastNotificationAt || null
    );
  }

  /**
   * Update alert in database
   */
  private updateAlert(alert: Alert): void {
    const db = getDatabase();

    db.prepare(`
      UPDATE alert_history
      SET status = ?, acknowledged_at = ?, acknowledged_by = ?, resolved_at = ?,
          notifications_sent = ?, notifications_failed = ?, last_notification_at = ?
      WHERE id = ?
    `).run(
      alert.status,
      alert.acknowledgedAt || null,
      alert.acknowledgedBy || null,
      alert.resolvedAt || null,
      alert.notificationsSent,
      alert.notificationsFailed,
      alert.lastNotificationAt || null,
      alert.id
    );
  }

  /**
   * Acknowledge an alert
   */
  public acknowledgeAlert(alertId: string, acknowledgedBy: string): Alert | null {
    const db = getDatabase();
    const alert = this.getAlert(alertId);

    if (!alert) {
      return null;
    }

    alert.status = AlertStatus.ACKNOWLEDGED;
    alert.acknowledgedAt = new Date().toISOString();
    alert.acknowledgedBy = acknowledgedBy;

    this.updateAlert(alert);

    this.emit('alertAcknowledged', alert);

    console.log(`[AlertManager] Alert acknowledged: ${alert.title} by ${acknowledgedBy}`);

    return alert;
  }

  /**
   * Resolve an alert
   */
  public resolveAlert(alertId: string): Alert | null {
    const alert = this.getAlert(alertId);

    if (!alert) {
      return null;
    }

    alert.status = AlertStatus.RESOLVED;
    alert.resolvedAt = new Date().toISOString();

    this.updateAlert(alert);

    this.emit('alertResolved', alert);

    // Record metric
    const metrics = getMetricsCollector();
    metrics.recordAlertResolved(alert.ruleName, alert.severity);

    console.log(`[AlertManager] Alert resolved: ${alert.title}`);

    return alert;
  }

  /**
   * Get alert by ID
   */
  public getAlert(alertId: string): Alert | null {
    const db = getDatabase();
    const row = db.prepare('SELECT * FROM alert_history WHERE id = ?').get(alertId) as any;

    if (!row) {
      return null;
    }

    return this.rowToAlert(row);
  }

  /**
   * Get recent alerts
   */
  public getRecentAlerts(limit: number = 50, offset: number = 0): Alert[] {
    const db = getDatabase();
    const rows = db
      .prepare('SELECT * FROM alert_history ORDER BY triggered_at DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as any[];

    return rows.map((row) => this.rowToAlert(row));
  }

  /**
   * Get alerts by status
   */
  public getAlertsByStatus(status: AlertStatus, limit: number = 50): Alert[] {
    const db = getDatabase();
    const rows = db
      .prepare('SELECT * FROM alert_history WHERE status = ? ORDER BY triggered_at DESC LIMIT ?')
      .all(status, limit) as any[];

    return rows.map((row) => this.rowToAlert(row));
  }

  /**
   * Convert database row to Alert object
   */
  private rowToAlert(row: any): Alert {
    return {
      id: row.id,
      ruleId: row.rule_id,
      ruleName: row.rule_name,
      severity: row.severity,
      status: row.status,
      title: row.title,
      message: row.message,
      context: JSON.parse(row.context),
      triggeredAt: row.triggered_at,
      acknowledgedAt: row.acknowledged_at,
      acknowledgedBy: row.acknowledged_by,
      resolvedAt: row.resolved_at,
      notificationsSent: row.notifications_sent,
      notificationsFailed: row.notifications_failed,
      lastNotificationAt: row.last_notification_at,
    };
  }

  /**
   * Get alert statistics
   */
  public getAlertStats(): {
    total: number;
    triggered: number;
    acknowledged: number;
    resolved: number;
    bySeverity: Record<string, number>;
  } {
    const db = getDatabase();

    const total = (db.prepare('SELECT COUNT(*) as count FROM alert_history').get() as any).count;
    const triggered = (
      db.prepare('SELECT COUNT(*) as count FROM alert_history WHERE status = ?').get('triggered') as any
    ).count;
    const acknowledged = (
      db
        .prepare('SELECT COUNT(*) as count FROM alert_history WHERE status = ?')
        .get('acknowledged') as any
    ).count;
    const resolved = (
      db.prepare('SELECT COUNT(*) as count FROM alert_history WHERE status = ?').get('resolved') as any
    ).count;

    const severityRows = db
      .prepare('SELECT severity, COUNT(*) as count FROM alert_history GROUP BY severity')
      .all() as any[];

    const bySeverity: Record<string, number> = {};
    for (const row of severityRows) {
      bySeverity[row.severity] = row.count;
    }

    return {
      total,
      triggered,
      acknowledged,
      resolved,
      bySeverity,
    };
  }
}

// Singleton instance
let alertManager: AlertManager | null = null;

/**
 * Get or create the global alert manager
 */
export function getAlertManager(): AlertManager {
  if (!alertManager) {
    alertManager = new AlertManager();
  }
  return alertManager;
}

/**
 * Shutdown the alert manager
 */
export function shutdownAlertManager(): void {
  if (alertManager) {
    alertManager.removeAllListeners();
    alertManager = null;
    console.log('[AlertManager] Shutdown complete');
  }
}
