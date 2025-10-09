import { BaseChannel } from './BaseChannel';
import { Alert, ChannelConfig, SlackChannelConfig } from '../types';

/**
 * Slack notification channel using webhooks
 */
export class SlackChannel extends BaseChannel {
  private slackConfig: SlackChannelConfig;

  constructor(config: ChannelConfig) {
    super(config);
    this.slackConfig = config.config as SlackChannelConfig;
    this.validateConfig();
  }

  /**
   * Validate Slack channel configuration
   */
  public validateConfig(): void {
    if (!this.slackConfig.webhookUrl) {
      throw new Error('Slack channel requires webhook URL');
    }

    if (!this.slackConfig.webhookUrl.startsWith('https://hooks.slack.com/')) {
      throw new Error('Invalid Slack webhook URL format');
    }
  }

  /**
   * Send Slack notification
   */
  protected async sendNotification(alert: Alert): Promise<void> {
    const payload = this.formatSlackMessage(alert);

    try {
      const response = await fetch(this.slackConfig.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Slack API returned ${response.status}: ${errorText}`);
      }

      console.log(`[SlackChannel] Notification sent successfully to ${this.config.name}`);
    } catch (error: any) {
      console.error(`[SlackChannel] Failed to send notification:`, error.message);
      throw error;
    }
  }

  /**
   * Format Slack message with Block Kit
   */
  private formatSlackMessage(alert: Alert): any {
    const severityColor = this.getSeverityColor(alert.severity);
    const icon = this.getSeverityIcon(alert.severity);

    const blocks: any[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `${icon} ${alert.title}`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*Severity:*\n${alert.severity.toUpperCase()}`,
          },
          {
            type: 'mrkdwn',
            text: `*Status:*\n${alert.status}`,
          },
          {
            type: 'mrkdwn',
            text: `*Rule:*\n${alert.ruleName}`,
          },
          {
            type: 'mrkdwn',
            text: `*Triggered:*\n<!date^${Math.floor(new Date(alert.triggeredAt).getTime() / 1000)}^{date_short_pretty} at {time}|${alert.triggeredAt}>`,
          },
        ],
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: alert.message,
        },
      },
    ];

    // Add context if present
    if (Object.keys(alert.context).length > 0) {
      const contextFields = Object.entries(alert.context)
        .slice(0, 10) // Slack has field limits
        .map(([key, value]) => ({
          type: 'mrkdwn',
          text: `*${key}:* ${this.formatContextValue(value)}`,
        }));

      blocks.push({
        type: 'section',
        fields: contextFields,
      });
    }

    // Add acknowledgment info if present
    if (alert.acknowledgedAt) {
      blocks.push({
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `Acknowledged by ${alert.acknowledgedBy} at <!date^${Math.floor(new Date(alert.acknowledgedAt).getTime() / 1000)}^{date_short_pretty} {time}|${alert.acknowledgedAt}>`,
          },
        ],
      });
    }

    const payload: any = {
      blocks,
      attachments: [
        {
          color: severityColor,
          fallback: `${icon} ${alert.title} - ${alert.severity.toUpperCase()}`,
        },
      ],
    };

    // Add optional overrides
    if (this.slackConfig.channel) {
      payload.channel = this.slackConfig.channel;
    }

    if (this.slackConfig.username) {
      payload.username = this.slackConfig.username;
    }

    if (this.slackConfig.iconEmoji) {
      payload.icon_emoji = this.slackConfig.iconEmoji;
    }

    return payload;
  }

  /**
   * Get severity color for Slack attachments
   */
  private getSeverityColor(severity: string): string {
    switch (severity) {
      case 'critical':
        return '#dc3545';
      case 'error':
        return '#fd7e14';
      case 'warning':
        return '#ffc107';
      case 'info':
        return '#0dcaf0';
      default:
        return '#6c757d';
    }
  }

  /**
   * Format context value for Slack
   */
  private formatContextValue(value: any): string {
    if (typeof value === 'object') {
      return `\`${JSON.stringify(value)}\``;
    }
    if (typeof value === 'string' && value.length > 50) {
      return `\`${value.substring(0, 47)}...\``;
    }
    return `\`${value}\``;
  }
}
