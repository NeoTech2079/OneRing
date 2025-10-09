import { BaseChannel } from './BaseChannel';
import { Alert, ChannelConfig, DiscordChannelConfig } from '../types';

/**
 * Discord notification channel using webhooks
 */
export class DiscordChannel extends BaseChannel {
  private discordConfig: DiscordChannelConfig;

  constructor(config: ChannelConfig) {
    super(config);
    this.discordConfig = config.config as DiscordChannelConfig;
    this.validateConfig();
  }

  /**
   * Validate Discord channel configuration
   */
  public validateConfig(): void {
    if (!this.discordConfig.webhookUrl) {
      throw new Error('Discord channel requires webhook URL');
    }

    if (!this.discordConfig.webhookUrl.includes('discord.com/api/webhooks/')) {
      throw new Error('Invalid Discord webhook URL format');
    }
  }

  /**
   * Send Discord notification
   */
  protected async sendNotification(alert: Alert): Promise<void> {
    const payload = this.formatDiscordMessage(alert);

    try {
      const response = await fetch(this.discordConfig.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Discord API returned ${response.status}: ${errorText}`);
      }

      console.log(`[DiscordChannel] Notification sent successfully to ${this.config.name}`);
    } catch (error: any) {
      console.error(`[DiscordChannel] Failed to send notification:`, error.message);
      throw error;
    }
  }

  /**
   * Format Discord message with embeds
   */
  private formatDiscordMessage(alert: Alert): any {
    const severityColor = this.getSeverityColorCode(alert.severity);
    const icon = this.getSeverityIcon(alert.severity);

    const embed: any = {
      title: `${icon} ${alert.title}`,
      description: alert.message,
      color: severityColor,
      fields: [
        {
          name: 'Severity',
          value: alert.severity.toUpperCase(),
          inline: true,
        },
        {
          name: 'Status',
          value: alert.status,
          inline: true,
        },
        {
          name: 'Rule',
          value: alert.ruleName,
          inline: false,
        },
      ],
      timestamp: alert.triggeredAt,
      footer: {
        text: 'OneRing MCP Hub Monitoring',
      },
    };

    // Add context fields
    if (Object.keys(alert.context).length > 0) {
      const contextFields = Object.entries(alert.context)
        .slice(0, 20) // Discord allows up to 25 fields
        .map(([key, value]) => ({
          name: key,
          value: this.formatContextValue(value),
          inline: true,
        }));

      embed.fields.push(...contextFields);
    }

    // Add acknowledgment info
    if (alert.acknowledgedAt) {
      embed.fields.push({
        name: 'Acknowledged',
        value: `By ${alert.acknowledgedBy} at ${new Date(alert.acknowledgedAt).toLocaleString()}`,
        inline: false,
      });
    }

    const payload: any = {
      embeds: [embed],
    };

    // Add optional overrides
    if (this.discordConfig.username) {
      payload.username = this.discordConfig.username;
    }

    if (this.discordConfig.avatarUrl) {
      payload.avatar_url = this.discordConfig.avatarUrl;
    }

    return payload;
  }

  /**
   * Get severity color code for Discord (decimal)
   */
  private getSeverityColorCode(severity: string): number {
    switch (severity) {
      case 'critical':
        return 0xdc3545; // Red
      case 'error':
        return 0xfd7e14; // Orange
      case 'warning':
        return 0xffc107; // Yellow
      case 'info':
        return 0x0dcaf0; // Cyan
      default:
        return 0x6c757d; // Gray
    }
  }

  /**
   * Format context value for Discord
   */
  private formatContextValue(value: any): string {
    if (typeof value === 'object') {
      const jsonStr = JSON.stringify(value);
      return jsonStr.length > 1024 ? `\`${jsonStr.substring(0, 1020)}...\`` : `\`${jsonStr}\``;
    }
    const strValue = String(value);
    return strValue.length > 1024 ? `${strValue.substring(0, 1020)}...` : strValue;
  }
}
