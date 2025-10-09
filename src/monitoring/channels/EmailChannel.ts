import nodemailer, { Transporter } from 'nodemailer';
import { BaseChannel } from './BaseChannel';
import { Alert, ChannelConfig, EmailChannelConfig } from '../types';

/**
 * Email notification channel using SMTP
 */
export class EmailChannel extends BaseChannel {
  private transporter: Transporter | null = null;
  private emailConfig: EmailChannelConfig;

  constructor(config: ChannelConfig) {
    super(config);
    this.emailConfig = config.config as EmailChannelConfig;
    this.validateConfig();
    this.initializeTransporter();
  }

  /**
   * Validate email channel configuration
   */
  public validateConfig(): void {
    if (!this.emailConfig.smtp) {
      throw new Error('Email channel requires SMTP configuration');
    }

    if (!this.emailConfig.smtp.host) {
      throw new Error('Email channel requires SMTP host');
    }

    if (!this.emailConfig.smtp.port) {
      throw new Error('Email channel requires SMTP port');
    }

    if (!this.emailConfig.smtp.auth || !this.emailConfig.smtp.auth.user || !this.emailConfig.smtp.auth.pass) {
      throw new Error('Email channel requires SMTP authentication credentials');
    }

    if (!this.emailConfig.from) {
      throw new Error('Email channel requires "from" address');
    }

    if (!this.emailConfig.to || this.emailConfig.to.length === 0) {
      throw new Error('Email channel requires at least one "to" address');
    }

    // Validate email addresses format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(this.emailConfig.from)) {
      throw new Error(`Invalid "from" email address: ${this.emailConfig.from}`);
    }

    for (const email of this.emailConfig.to) {
      if (!emailRegex.test(email)) {
        throw new Error(`Invalid "to" email address: ${email}`);
      }
    }

    if (this.emailConfig.cc) {
      for (const email of this.emailConfig.cc) {
        if (!emailRegex.test(email)) {
          throw new Error(`Invalid "cc" email address: ${email}`);
        }
      }
    }

    if (this.emailConfig.bcc) {
      for (const email of this.emailConfig.bcc) {
        if (!emailRegex.test(email)) {
          throw new Error(`Invalid "bcc" email address: ${email}`);
        }
      }
    }
  }

  /**
   * Initialize SMTP transporter
   */
  private initializeTransporter(): void {
    try {
      this.transporter = nodemailer.createTransport({
        host: this.emailConfig.smtp.host,
        port: this.emailConfig.smtp.port,
        secure: this.emailConfig.smtp.secure,
        auth: {
          user: this.emailConfig.smtp.auth.user,
          pass: this.emailConfig.smtp.auth.pass,
        },
      });

      console.log(`[EmailChannel] SMTP transporter initialized for ${this.config.name}`);
    } catch (error: any) {
      console.error(`[EmailChannel] Failed to initialize transporter:`, error.message);
      throw error;
    }
  }

  /**
   * Send email notification
   */
  protected async sendNotification(alert: Alert): Promise<void> {
    if (!this.transporter) {
      throw new Error('SMTP transporter not initialized');
    }

    const subject = this.formatSubject(alert);
    const html = this.formatHtmlMessage(alert);
    const text = this.formatMessage(alert);

    try {
      const info = await this.transporter.sendMail({
        from: this.emailConfig.from,
        to: this.emailConfig.to.join(', '),
        cc: this.emailConfig.cc?.join(', '),
        bcc: this.emailConfig.bcc?.join(', '),
        subject,
        text,
        html,
      });

      console.log(`[EmailChannel] Email sent successfully: ${info.messageId}`);
    } catch (error: any) {
      console.error(`[EmailChannel] Failed to send email:`, error.message);
      throw error;
    }
  }

  /**
   * Format email subject
   */
  private formatSubject(alert: Alert): string {
    const icon = this.getSeverityIcon(alert.severity);
    return `${icon} [${alert.severity.toUpperCase()}] ${alert.title}`;
  }

  /**
   * Format HTML email message
   */
  private formatHtmlMessage(alert: Alert): string {
    const severityColor = this.getSeverityColor(alert.severity);
    const statusBadge = this.getStatusBadge(alert.status);

    let html = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body {
      font-family: Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background-color: ${severityColor};
      color: white;
      padding: 20px;
      border-radius: 5px 5px 0 0;
    }
    .header h1 {
      margin: 0;
      font-size: 24px;
    }
    .content {
      background-color: #f9f9f9;
      padding: 20px;
      border: 1px solid #ddd;
      border-top: none;
    }
    .badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 3px;
      font-size: 12px;
      font-weight: bold;
      margin-right: 10px;
    }
    .severity-${alert.severity} {
      background-color: ${severityColor};
      color: white;
    }
    .status {
      background-color: #6c757d;
      color: white;
    }
    .context {
      background-color: #fff;
      padding: 15px;
      border-left: 4px solid ${severityColor};
      margin: 15px 0;
    }
    .context-item {
      margin: 5px 0;
    }
    .footer {
      margin-top: 20px;
      padding-top: 20px;
      border-top: 1px solid #ddd;
      font-size: 12px;
      color: #666;
    }
    .timestamp {
      font-style: italic;
      color: #666;
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${this.getSeverityIcon(alert.severity)} ${alert.title}</h1>
  </div>
  <div class="content">
    <div style="margin-bottom: 15px;">
      <span class="badge severity-${alert.severity}">${alert.severity.toUpperCase()}</span>
      <span class="badge status">${statusBadge}</span>
    </div>

    <p><strong>Rule:</strong> ${alert.ruleName}</p>
    <p>${alert.message}</p>
`;

    // Add context if present
    if (Object.keys(alert.context).length > 0) {
      html += `
    <div class="context">
      <strong>Context:</strong>
`;
      for (const [key, value] of Object.entries(alert.context)) {
        html += `      <div class="context-item"><strong>${key}:</strong> ${this.formatContextValue(value)}</div>\n`;
      }
      html += `    </div>\n`;
    }

    // Add timestamps
    html += `
    <div class="footer">
      <p class="timestamp"><strong>Triggered:</strong> ${new Date(alert.triggeredAt).toLocaleString()}</p>
`;

    if (alert.acknowledgedAt) {
      html += `      <p class="timestamp"><strong>Acknowledged:</strong> ${new Date(alert.acknowledgedAt).toLocaleString()} by ${alert.acknowledgedBy}</p>\n`;
    }

    if (alert.resolvedAt) {
      html += `      <p class="timestamp"><strong>Resolved:</strong> ${new Date(alert.resolvedAt).toLocaleString()}</p>\n`;
    }

    html += `
      <p style="margin-top: 15px; font-size: 11px;">
        This is an automated alert from OneRing MCP Hub monitoring system.
      </p>
    </div>
  </div>
</body>
</html>
`;

    return html;
  }

  /**
   * Get severity color for styling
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
   * Get status badge text
   */
  private getStatusBadge(status: string): string {
    switch (status) {
      case 'triggered':
        return 'ACTIVE';
      case 'acknowledged':
        return 'ACKNOWLEDGED';
      case 'resolved':
        return 'RESOLVED';
      default:
        return status.toUpperCase();
    }
  }

  /**
   * Format context value for display
   */
  private formatContextValue(value: any): string {
    if (typeof value === 'object') {
      return `<code>${JSON.stringify(value, null, 2)}</code>`;
    }
    return String(value);
  }

  /**
   * Verify SMTP connection
   */
  public async verifyConnection(): Promise<boolean> {
    if (!this.transporter) {
      return false;
    }

    try {
      await this.transporter.verify();
      console.log(`[EmailChannel] SMTP connection verified for ${this.config.name}`);
      return true;
    } catch (error: any) {
      console.error(`[EmailChannel] SMTP verification failed:`, error.message);
      return false;
    }
  }

  /**
   * Close transporter connection
   */
  public async close(): Promise<void> {
    if (this.transporter) {
      this.transporter.close();
      this.transporter = null;
      console.log(`[EmailChannel] SMTP transporter closed for ${this.config.name}`);
    }
  }
}
