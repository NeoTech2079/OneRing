import { BaseChannel } from './BaseChannel';
import { Alert, ChannelConfig, WebhookChannelConfig } from '../types';

/**
 * Generic webhook notification channel
 * Supports custom HTTP endpoints with flexible authentication
 */
export class WebhookChannel extends BaseChannel {
  private webhookConfig: WebhookChannelConfig;

  constructor(config: ChannelConfig) {
    super(config);
    this.webhookConfig = config.config as WebhookChannelConfig;
    this.validateConfig();
  }

  /**
   * Validate webhook channel configuration
   */
  public validateConfig(): void {
    if (!this.webhookConfig.url) {
      throw new Error('Webhook channel requires URL');
    }

    try {
      new URL(this.webhookConfig.url);
    } catch (error) {
      throw new Error('Invalid webhook URL format');
    }

    if (!this.webhookConfig.method) {
      throw new Error('Webhook channel requires HTTP method');
    }

    if (!['POST', 'PUT', 'PATCH'].includes(this.webhookConfig.method)) {
      throw new Error('Webhook method must be POST, PUT, or PATCH');
    }

    // Validate auth configuration
    const authType = this.webhookConfig.authType || 'none';
    if (authType === 'bearer' && !this.webhookConfig.authToken) {
      throw new Error('Bearer auth requires authToken');
    }

    if (authType === 'basic' && (!this.webhookConfig.authUsername || !this.webhookConfig.authPassword)) {
      throw new Error('Basic auth requires authUsername and authPassword');
    }
  }

  /**
   * Send webhook notification
   */
  protected async sendNotification(alert: Alert): Promise<void> {
    const payload = this.formatWebhookPayload(alert);
    const headers = this.buildHeaders();

    try {
      const response = await fetch(this.webhookConfig.url, {
        method: this.webhookConfig.method,
        headers,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Webhook returned ${response.status}: ${errorText}`);
      }

      console.log(`[WebhookChannel] Notification sent successfully to ${this.config.name}`);
    } catch (error: any) {
      console.error(`[WebhookChannel] Failed to send notification:`, error.message);
      throw error;
    }
  }

  /**
   * Build HTTP headers including authentication
   */
  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'OneRing-MCP-Hub/1.0',
    };

    // Add custom headers
    if (this.webhookConfig.headers) {
      Object.assign(headers, this.webhookConfig.headers);
    }

    // Add authentication headers
    const authType = this.webhookConfig.authType || 'none';

    if (authType === 'bearer' && this.webhookConfig.authToken) {
      headers['Authorization'] = `Bearer ${this.webhookConfig.authToken}`;
    }

    if (authType === 'basic' && this.webhookConfig.authUsername && this.webhookConfig.authPassword) {
      const credentials = Buffer.from(
        `${this.webhookConfig.authUsername}:${this.webhookConfig.authPassword}`
      ).toString('base64');
      headers['Authorization'] = `Basic ${credentials}`;
    }

    return headers;
  }

  /**
   * Format webhook payload
   * Uses a standardized format that can be customized
   */
  private formatWebhookPayload(alert: Alert): any {
    return {
      event: 'alert',
      timestamp: new Date().toISOString(),
      alert: {
        id: alert.id,
        ruleId: alert.ruleId,
        ruleName: alert.ruleName,
        severity: alert.severity,
        status: alert.status,
        title: alert.title,
        message: alert.message,
        context: alert.context,
        triggeredAt: alert.triggeredAt,
        acknowledgedAt: alert.acknowledgedAt,
        acknowledgedBy: alert.acknowledgedBy,
        resolvedAt: alert.resolvedAt,
      },
      source: {
        system: 'OneRing MCP Hub',
        version: '1.0.0',
      },
    };
  }

  /**
   * Test webhook connection
   */
  public async testConnection(): Promise<boolean> {
    try {
      const testPayload = {
        event: 'test',
        timestamp: new Date().toISOString(),
        message: 'Test notification from OneRing MCP Hub',
      };

      const headers = this.buildHeaders();

      const response = await fetch(this.webhookConfig.url, {
        method: this.webhookConfig.method,
        headers,
        body: JSON.stringify(testPayload),
      });

      if (response.ok) {
        console.log(`[WebhookChannel] Test notification successful for ${this.config.name}`);
        return true;
      } else {
        console.error(`[WebhookChannel] Test notification failed: ${response.status}`);
        return false;
      }
    } catch (error: any) {
      console.error(`[WebhookChannel] Test connection failed:`, error.message);
      return false;
    }
  }
}
