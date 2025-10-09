/**
 * Monitoring and Alerting System
 * Exports all monitoring components
 */

// Types
export * from './types';

// Metrics Collector
export {
  MetricsCollector,
  getMetricsCollector,
  shutdownMetricsCollector,
} from './MetricsCollector';

// Alert Rules Engine
export {
  AlertRulesEngine,
  getAlertRulesEngine,
  shutdownAlertRulesEngine,
} from './AlertRules';

// Alert Manager
export {
  AlertManager,
  getAlertManager,
  shutdownAlertManager,
} from './AlertManager';

// Notification Channels
export { BaseChannel } from './channels/BaseChannel';
export { EmailChannel } from './channels/EmailChannel';
export { SlackChannel } from './channels/SlackChannel';
export { DiscordChannel } from './channels/DiscordChannel';
export { WebhookChannel } from './channels/WebhookChannel';
