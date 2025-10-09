import { Router, Request, Response } from 'express';
import { getAlertManager } from '../monitoring/AlertManager';
import { getAlertRulesEngine } from '../monitoring/AlertRules';
import { AlertRule, AlertStatus, AlertRuleType, AlertSeverity, ConditionOperator } from '../monitoring/types';

const router = Router();

/**
 * GET /api/alerts
 * List alerts with optional filtering
 */
router.get('/', (req: Request, res: Response) => {
  try {
    const alertManager = getAlertManager();
    const { status, limit = '50', offset = '0' } = req.query;

    let alerts;

    if (status && typeof status === 'string') {
      // Validate status
      if (!['triggered', 'acknowledged', 'resolved'].includes(status)) {
        return res.status(400).json({
          error: 'Invalid status',
          message: 'Status must be one of: triggered, acknowledged, resolved',
        });
      }

      alerts = alertManager.getAlertsByStatus(status as AlertStatus, parseInt(limit as string, 10));
    } else {
      alerts = alertManager.getRecentAlerts(
        parseInt(limit as string, 10),
        parseInt(offset as string, 10)
      );
    }

    const stats = alertManager.getAlertStats();

    res.json({
      alerts,
      stats,
      pagination: {
        limit: parseInt(limit as string, 10),
        offset: parseInt(offset as string, 10),
      },
    });
  } catch (error: any) {
    console.error('[API] Error fetching alerts:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * GET /api/alerts/stats
 * Get alert statistics
 */
router.get('/stats', (req: Request, res: Response) => {
  try {
    const alertManager = getAlertManager();
    const stats = alertManager.getAlertStats();

    res.json(stats);
  } catch (error: any) {
    console.error('[API] Error fetching alert stats:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * GET /api/alerts/:id
 * Get specific alert by ID
 */
router.get('/:id', (req: Request, res: Response) => {
  try {
    const alertManager = getAlertManager();
    const { id } = req.params;

    const alert = alertManager.getAlert(id);

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    res.json(alert);
  } catch (error: any) {
    console.error('[API] Error fetching alert:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * POST /api/alerts/:id/acknowledge
 * Acknowledge an alert
 */
router.post('/:id/acknowledge', (req: Request, res: Response) => {
  try {
    const alertManager = getAlertManager();
    const { id } = req.params;
    const { acknowledgedBy } = req.body;

    if (!acknowledgedBy) {
      return res.status(400).json({
        error: 'Missing acknowledgedBy',
        message: 'Request body must include acknowledgedBy field',
      });
    }

    const alert = alertManager.acknowledgeAlert(id, acknowledgedBy);

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    res.json({
      success: true,
      alert,
      message: `Alert acknowledged by ${acknowledgedBy}`,
    });
  } catch (error: any) {
    console.error('[API] Error acknowledging alert:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * POST /api/alerts/:id/resolve
 * Resolve an alert
 */
router.post('/:id/resolve', (req: Request, res: Response) => {
  try {
    const alertManager = getAlertManager();
    const { id } = req.params;

    const alert = alertManager.resolveAlert(id);

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    res.json({
      success: true,
      alert,
      message: 'Alert resolved',
    });
  } catch (error: any) {
    console.error('[API] Error resolving alert:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * GET /api/alerts/rules
 * List all alert rules
 */
router.get('/rules/list', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    const rules = rulesEngine.getAllRules();

    res.json({
      rules,
      count: rules.length,
    });
  } catch (error: any) {
    console.error('[API] Error fetching alert rules:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * GET /api/alerts/rules/:id
 * Get specific alert rule
 */
router.get('/rules/:id', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    const { id } = req.params;

    const rule = rulesEngine.getRule(id);

    if (!rule) {
      return res.status(404).json({ error: 'Alert rule not found' });
    }

    res.json(rule);
  } catch (error: any) {
    console.error('[API] Error fetching alert rule:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * POST /api/alerts/rules
 * Create or update an alert rule
 */
router.post('/rules', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    const ruleData = req.body;

    // Validate required fields
    if (!ruleData.name) {
      return res.status(400).json({ error: 'Missing name', message: 'Rule name is required' });
    }

    if (!ruleData.type) {
      return res.status(400).json({ error: 'Missing type', message: 'Rule type is required' });
    }

    if (!ruleData.severity) {
      return res.status(400).json({ error: 'Missing severity', message: 'Rule severity is required' });
    }

    if (!ruleData.condition) {
      return res.status(400).json({ error: 'Missing condition', message: 'Rule condition is required' });
    }

    if (!ruleData.channels || !Array.isArray(ruleData.channels)) {
      return res.status(400).json({
        error: 'Missing channels',
        message: 'Rule must specify notification channels (can be empty array)',
      });
    }

    // Validate enums
    if (!Object.values(AlertRuleType).includes(ruleData.type)) {
      return res.status(400).json({
        error: 'Invalid type',
        message: `Type must be one of: ${Object.values(AlertRuleType).join(', ')}`,
      });
    }

    if (!Object.values(AlertSeverity).includes(ruleData.severity)) {
      return res.status(400).json({
        error: 'Invalid severity',
        message: `Severity must be one of: ${Object.values(AlertSeverity).join(', ')}`,
      });
    }

    if (!Object.values(ConditionOperator).includes(ruleData.condition.operator)) {
      return res.status(400).json({
        error: 'Invalid operator',
        message: `Operator must be one of: ${Object.values(ConditionOperator).join(', ')}`,
      });
    }

    if (typeof ruleData.condition.threshold !== 'number') {
      return res.status(400).json({
        error: 'Invalid threshold',
        message: 'Condition threshold must be a number',
      });
    }

    // Set defaults
    if (ruleData.enabled === undefined) {
      ruleData.enabled = true;
    }

    if (!ruleData.cooldownMs) {
      ruleData.cooldownMs = 300000; // 5 minutes default
    }

    const savedRule = rulesEngine.saveRule(ruleData);

    res.json({
      success: true,
      rule: savedRule,
      message: ruleData.id ? 'Rule updated successfully' : 'Rule created successfully',
    });
  } catch (error: any) {
    console.error('[API] Error saving alert rule:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * DELETE /api/alerts/rules/:id
 * Delete an alert rule
 */
router.delete('/rules/:id', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    const { id } = req.params;

    const deleted = rulesEngine.deleteRule(id);

    if (!deleted) {
      return res.status(404).json({ error: 'Alert rule not found' });
    }

    res.json({
      success: true,
      message: 'Alert rule deleted successfully',
    });
  } catch (error: any) {
    console.error('[API] Error deleting alert rule:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * PUT /api/alerts/rules/:id/enable
 * Enable/disable an alert rule
 */
router.put('/rules/:id/enable', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    const { id } = req.params;
    const { enabled } = req.body;

    if (typeof enabled !== 'boolean') {
      return res.status(400).json({
        error: 'Invalid enabled value',
        message: 'enabled must be a boolean',
      });
    }

    const updated = rulesEngine.setRuleEnabled(id, enabled);

    if (!updated) {
      return res.status(404).json({ error: 'Alert rule not found' });
    }

    res.json({
      success: true,
      message: `Alert rule ${enabled ? 'enabled' : 'disabled'} successfully`,
    });
  } catch (error: any) {
    console.error('[API] Error updating alert rule:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

/**
 * POST /api/alerts/rules/reload
 * Reload alert rules from database
 */
router.post('/rules/reload', (req: Request, res: Response) => {
  try {
    const rulesEngine = getAlertRulesEngine();
    rulesEngine.reloadRules();

    res.json({
      success: true,
      message: 'Alert rules reloaded successfully',
    });
  } catch (error: any) {
    console.error('[API] Error reloading alert rules:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

export default router;
