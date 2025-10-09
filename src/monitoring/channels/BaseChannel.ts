import { Alert, ChannelConfig, NotificationResult } from '../types';

/**
 * Abstract base class for notification channels
 * Provides common functionality for all notification channels
 */
export abstract class BaseChannel {
  protected config: ChannelConfig;
  protected retryAttempts: number;
  protected retryDelayMs: number;

  constructor(config: ChannelConfig) {
    this.config = config;
    this.retryAttempts = config.retryAttempts ?? 3;
    this.retryDelayMs = config.retryDelayMs ?? 1000;
  }

  /**
   * Send notification with retry logic
   */
  public async send(alert: Alert): Promise<NotificationResult> {
    if (!this.config.enabled) {
      return {
        success: false,
        channelId: this.config.id,
        channelName: this.config.name,
        error: 'Channel is disabled',
        sentAt: new Date().toISOString(),
        attempts: 0,
      };
    }

    let lastError: string | undefined;
    let attempts = 0;

    for (let i = 0; i <= this.retryAttempts; i++) {
      attempts++;

      try {
        await this.sendNotification(alert);

        console.log(
          `[${this.constructor.name}] Notification sent successfully to ${this.config.name} (attempt ${attempts})`
        );

        return {
          success: true,
          channelId: this.config.id,
          channelName: this.config.name,
          sentAt: new Date().toISOString(),
          attempts,
        };
      } catch (error: any) {
        lastError = error.message;
        console.error(
          `[${this.constructor.name}] Failed to send notification to ${this.config.name} (attempt ${attempts}):`,
          error.message
        );

        // Don't retry on the last attempt
        if (i < this.retryAttempts) {
          await this.delay(this.retryDelayMs * (i + 1)); // Exponential backoff
        }
      }
    }

    return {
      success: false,
      channelId: this.config.id,
      channelName: this.config.name,
      error: lastError,
      sentAt: new Date().toISOString(),
      attempts,
    };
  }

  /**
   * Validate channel configuration
   * Throws error if configuration is invalid
   */
  public abstract validateConfig(): void;

  /**
   * Send notification (implementation specific)
   * Throws error on failure
   */
  protected abstract sendNotification(alert: Alert): Promise<void>;

  /**
   * Format alert message for this channel
   * Can be overridden by subclasses
   */
  protected formatMessage(alert: Alert): string {
    const lines = [
      `Alert: ${alert.title}`,
      `Severity: ${alert.severity.toUpperCase()}`,
      `Status: ${alert.status}`,
      ``,
      alert.message,
    ];

    if (Object.keys(alert.context).length > 0) {
      lines.push('');
      lines.push('Context:');
      for (const [key, value] of Object.entries(alert.context)) {
        lines.push(`  ${key}: ${JSON.stringify(value)}`);
      }
    }

    lines.push('');
    lines.push(`Triggered: ${alert.triggeredAt}`);

    if (alert.acknowledgedAt) {
      lines.push(`Acknowledged: ${alert.acknowledgedAt} by ${alert.acknowledgedBy}`);
    }

    return lines.join('\n');
  }

  /**
   * Get severity emoji/icon for visual clarity
   */
  protected getSeverityIcon(severity: string): string {
    switch (severity) {
      case 'critical':
        return '🔴';
      case 'error':
        return '🟠';
      case 'warning':
        return '🟡';
      case 'info':
        return '🔵';
      default:
        return '⚪';
    }
  }

  /**
   * Delay helper for retry logic
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get channel ID
   */
  public getId(): string {
    return this.config.id;
  }

  /**
   * Get channel name
   */
  public getName(): string {
    return this.config.name;
  }

  /**
   * Get channel type
   */
  public getType(): string {
    return this.config.type;
  }

  /**
   * Check if channel is enabled
   */
  public isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Update channel configuration
   */
  public updateConfig(config: Partial<ChannelConfig>): void {
    this.config = { ...this.config, ...config };

    if (config.retryAttempts !== undefined) {
      this.retryAttempts = config.retryAttempts;
    }

    if (config.retryDelayMs !== undefined) {
      this.retryDelayMs = config.retryDelayMs;
    }
  }
}
