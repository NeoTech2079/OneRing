import {
  AlertRule,
  AlertRuleType,
  AlertEvaluationContext,
  ConditionOperator,
  AlertSeverity,
} from './types';
import { getDatabase } from '../db';
import { randomUUID } from 'crypto';

/**
 * Alert Rules Evaluation Engine
 * Evaluates alert conditions and determines when to trigger alerts
 */
export class AlertRulesEngine {
  private rules: Map<string, AlertRule> = new Map();

  constructor() {
    this.loadRulesFromDatabase();
  }

  /**
   * Load alert rules from database
   */
  private loadRulesFromDatabase(): void {
    const db = getDatabase();
    const rows = db.prepare('SELECT * FROM alert_rules WHERE enabled = 1').all() as any[];

    for (const row of rows) {
      const rule: AlertRule = {
        id: row.id,
        name: row.name,
        description: row.description,
        type: row.type as AlertRuleType,
        severity: row.severity as AlertSeverity,
        enabled: row.enabled === 1,
        condition: JSON.parse(row.condition),
        target: row.target ? JSON.parse(row.target) : undefined,
        channels: JSON.parse(row.channels),
        cooldownMs: row.cooldown_ms,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        lastTriggeredAt: row.last_triggered_at,
      };

      this.rules.set(rule.id, rule);
    }

    console.log(`[AlertRules] Loaded ${this.rules.size} enabled alert rules`);
  }

  /**
   * Reload rules from database (call after rule changes)
   */
  public reloadRules(): void {
    this.rules.clear();
    this.loadRulesFromDatabase();
  }

  /**
   * Evaluate all rules against a context
   * Returns rules that should trigger alerts
   */
  public evaluate(context: AlertEvaluationContext): AlertRule[] {
    const triggeredRules: AlertRule[] = [];

    for (const rule of this.rules.values()) {
      if (!rule.enabled) {
        continue;
      }

      if (this.evaluateRule(rule, context)) {
        triggeredRules.push(rule);
      }
    }

    return triggeredRules;
  }

  /**
   * Evaluate a single rule against context
   */
  private evaluateRule(rule: AlertRule, context: AlertEvaluationContext): boolean {
    switch (rule.type) {
      case AlertRuleType.HEALTH_CHECK_FAILURE:
        return this.evaluateHealthCheckFailure(rule, context);

      case AlertRuleType.ERROR_RATE:
        return this.evaluateErrorRate(rule, context);

      case AlertRuleType.RESPONSE_TIME:
        return this.evaluateResponseTime(rule, context);

      case AlertRuleType.RESOURCE_USAGE:
        return this.evaluateResourceUsage(rule, context);

      case AlertRuleType.PLUGIN_FAILURE:
        return this.evaluatePluginFailure(rule, context);

      case AlertRuleType.CUSTOM:
        return this.evaluateCustom(rule, context);

      default:
        console.warn(`[AlertRules] Unknown rule type: ${rule.type}`);
        return false;
    }
  }

  /**
   * Evaluate health check failure rule
   */
  private evaluateHealthCheckFailure(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.healthCheck) {
      return false;
    }

    // Check if rule targets specific server
    if (rule.target?.serverName && rule.target.serverName !== '*') {
      if (context.healthCheck.serverName !== rule.target.serverName) {
        return false;
      }
    }

    // Evaluate condition
    const { operator, threshold, consecutiveFailures } = rule.condition;

    // Check if health check is unhealthy
    if (context.healthCheck.healthy) {
      return false;
    }

    // Check consecutive failures threshold
    if (consecutiveFailures !== undefined) {
      return this.compareValues(
        context.healthCheck.consecutiveFailures,
        operator,
        consecutiveFailures
      );
    }

    // Simple unhealthy check
    return true;
  }

  /**
   * Evaluate error rate rule
   */
  private evaluateErrorRate(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.errorRate) {
      return false;
    }

    // Check if rule targets specific server
    if (rule.target?.serverName && rule.target.serverName !== '*') {
      if (context.errorRate.serverName !== rule.target.serverName) {
        return false;
      }
    }

    // Evaluate condition (error rate as percentage)
    const { operator, threshold } = rule.condition;
    return this.compareValues(context.errorRate.rate, operator, threshold);
  }

  /**
   * Evaluate response time rule
   */
  private evaluateResponseTime(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.responseTime) {
      return false;
    }

    // Check if rule targets specific server
    if (rule.target?.serverName && rule.target.serverName !== '*') {
      if (context.responseTime.serverName !== rule.target.serverName) {
        return false;
      }
    }

    // Evaluate condition (using average response time)
    const { operator, threshold } = rule.condition;
    return this.compareValues(context.responseTime.averageMs, operator, threshold);
  }

  /**
   * Evaluate resource usage rule
   */
  private evaluateResourceUsage(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.resourceUsage) {
      return false;
    }

    // Check if rule targets specific metric
    if (rule.target?.metric && context.resourceUsage.metric !== rule.target.metric) {
      return false;
    }

    // Evaluate condition
    const { operator, threshold } = rule.condition;
    return this.compareValues(context.resourceUsage.value, operator, threshold);
  }

  /**
   * Evaluate plugin failure rule
   */
  private evaluatePluginFailure(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.pluginFailure) {
      return false;
    }

    // Check if rule targets specific plugin
    if (rule.target?.plugin && rule.target.plugin !== '*') {
      if (context.pluginFailure.pluginName !== rule.target.plugin) {
        return false;
      }
    }

    // Plugin failures always trigger
    return true;
  }

  /**
   * Evaluate custom rule
   */
  private evaluateCustom(rule: AlertRule, context: AlertEvaluationContext): boolean {
    if (!context.custom) {
      return false;
    }

    // For custom rules, check if there's a value to evaluate
    const value = context.custom.value;
    if (value === undefined) {
      return false;
    }

    const { operator, threshold } = rule.condition;
    return this.compareValues(value, operator, threshold);
  }

  /**
   * Compare values using operator
   */
  private compareValues(actual: number, operator: ConditionOperator, expected: number): boolean {
    switch (operator) {
      case ConditionOperator.GREATER_THAN:
        return actual > expected;

      case ConditionOperator.GREATER_THAN_OR_EQUAL:
        return actual >= expected;

      case ConditionOperator.LESS_THAN:
        return actual < expected;

      case ConditionOperator.LESS_THAN_OR_EQUAL:
        return actual <= expected;

      case ConditionOperator.EQUAL:
        return actual === expected;

      case ConditionOperator.NOT_EQUAL:
        return actual !== expected;

      default:
        console.warn(`[AlertRules] Unknown operator: ${operator}`);
        return false;
    }
  }

  /**
   * Get all rules
   */
  public getAllRules(): AlertRule[] {
    return Array.from(this.rules.values());
  }

  /**
   * Get rule by ID
   */
  public getRule(ruleId: string): AlertRule | undefined {
    return this.rules.get(ruleId);
  }

  /**
   * Add or update rule
   */
  public saveRule(rule: Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): AlertRule {
    const db = getDatabase();
    const now = new Date().toISOString();

    const ruleId = rule.id || randomUUID();
    const isUpdate = !!rule.id;

    const savedRule: AlertRule = {
      ...rule,
      id: ruleId,
      createdAt: isUpdate ? (this.rules.get(ruleId)?.createdAt || now) : now,
      updatedAt: now,
    };

    if (isUpdate) {
      // Update existing rule
      db.prepare(`
        UPDATE alert_rules
        SET name = ?, description = ?, type = ?, severity = ?, enabled = ?,
            condition = ?, target = ?, channels = ?, cooldown_ms = ?, updated_at = ?
        WHERE id = ?
      `).run(
        savedRule.name,
        savedRule.description || null,
        savedRule.type,
        savedRule.severity,
        savedRule.enabled ? 1 : 0,
        JSON.stringify(savedRule.condition),
        savedRule.target ? JSON.stringify(savedRule.target) : null,
        JSON.stringify(savedRule.channels),
        savedRule.cooldownMs,
        savedRule.updatedAt,
        ruleId
      );
    } else {
      // Insert new rule
      db.prepare(`
        INSERT INTO alert_rules (
          id, name, description, type, severity, enabled,
          condition, target, channels, cooldown_ms, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ruleId,
        savedRule.name,
        savedRule.description || null,
        savedRule.type,
        savedRule.severity,
        savedRule.enabled ? 1 : 0,
        JSON.stringify(savedRule.condition),
        savedRule.target ? JSON.stringify(savedRule.target) : null,
        JSON.stringify(savedRule.channels),
        savedRule.cooldownMs,
        savedRule.createdAt,
        savedRule.updatedAt
      );
    }

    // Update in-memory cache
    this.rules.set(ruleId, savedRule);

    console.log(`[AlertRules] ${isUpdate ? 'Updated' : 'Created'} rule: ${savedRule.name}`);

    return savedRule;
  }

  /**
   * Delete rule
   */
  public deleteRule(ruleId: string): boolean {
    const db = getDatabase();

    const result = db.prepare('DELETE FROM alert_rules WHERE id = ?').run(ruleId);

    if (result.changes > 0) {
      this.rules.delete(ruleId);
      console.log(`[AlertRules] Deleted rule: ${ruleId}`);
      return true;
    }

    return false;
  }

  /**
   * Update rule last triggered timestamp
   */
  public updateLastTriggered(ruleId: string): void {
    const db = getDatabase();
    const now = new Date().toISOString();

    db.prepare('UPDATE alert_rules SET last_triggered_at = ? WHERE id = ?').run(now, ruleId);

    const rule = this.rules.get(ruleId);
    if (rule) {
      rule.lastTriggeredAt = now;
    }
  }

  /**
   * Enable/disable rule
   */
  public setRuleEnabled(ruleId: string, enabled: boolean): boolean {
    const db = getDatabase();

    const result = db.prepare('UPDATE alert_rules SET enabled = ? WHERE id = ?').run(
      enabled ? 1 : 0,
      ruleId
    );

    if (result.changes > 0) {
      const rule = this.rules.get(ruleId);
      if (rule) {
        rule.enabled = enabled;
      }

      console.log(`[AlertRules] ${enabled ? 'Enabled' : 'Disabled'} rule: ${ruleId}`);
      return true;
    }

    return false;
  }
}

// Singleton instance
let alertRulesEngine: AlertRulesEngine | null = null;

/**
 * Get or create the global alert rules engine
 */
export function getAlertRulesEngine(): AlertRulesEngine {
  if (!alertRulesEngine) {
    alertRulesEngine = new AlertRulesEngine();
  }
  return alertRulesEngine;
}

/**
 * Shutdown the alert rules engine
 */
export function shutdownAlertRulesEngine(): void {
  if (alertRulesEngine) {
    alertRulesEngine = null;
    console.log('[AlertRules] Engine shutdown complete');
  }
}
