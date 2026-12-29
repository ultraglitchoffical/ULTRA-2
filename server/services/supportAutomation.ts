// Deterministic, configurable, reversible Support Desk automation engine.
// Operates without mandatory AI calls.

import type {
  AutomationAction,
  AutomationCondition,
  AutomationTrigger,
  SupportAutomationRule,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus
} from '../../src/types/support';
import { SUPPORT_PRIORITIES, SUPPORT_STATUSES } from '../../src/types/support';

export interface AutomationEvaluationContext {
  trigger: AutomationTrigger;
  ticket: SupportTicket;
  messageBody?: string;
  recentDuplicateTicket?: SupportTicket | null;
  now?: Date;
}

export interface AutomationExecutionPlan {
  matchedRuleIds: string[];
  matchedRuleNames: string[];
  ticketPatch: Partial<SupportTicket>;
  tagsToAdd: string[];
  notifyAdmins: boolean;
  notifyReason?: string;
  duplicateOfTicketId?: string | null;
  events: string[];
}

export function evaluateCondition(
  condition: AutomationCondition,
  ctx: AutomationEvaluationContext
): boolean {
  let haystack = '';
  switch (condition.field) {
    case 'subject':
      haystack = ctx.ticket.subject || '';
      break;
    case 'body':
      haystack = ctx.messageBody || ctx.ticket.lastMessagePreview || '';
      break;
    case 'categorySlug':
      haystack = ctx.ticket.categorySlug || '';
      break;
    case 'source':
      haystack = ctx.ticket.source || '';
      break;
    case 'priority':
      haystack = ctx.ticket.priority || '';
      break;
    case 'status':
      haystack = ctx.ticket.status || '';
      break;
    case 'requesterEmail':
      haystack = ctx.ticket.requesterEmail || '';
      break;
    default:
      return false;
  }

  const hay = haystack.toLowerCase();
  const needle = String(condition.value || '').toLowerCase().trim();
  if (!needle) return false;

  switch (condition.operator) {
    case 'contains':
      return hay.includes(needle);
    case 'equals':
      return hay === needle;
    case 'starts_with':
      return hay.startsWith(needle);
    case 'in_list': {
      const items = needle.split(',').map((s) => s.trim()).filter(Boolean);
      return items.includes(hay);
    }
    default:
      return false;
  }
}

export function evaluateRule(
  rule: SupportAutomationRule,
  ctx: AutomationEvaluationContext
): boolean {
  if (!rule.isEnabled || rule.trigger !== ctx.trigger) return false;
  if (!rule.conditions || rule.conditions.length === 0) return true;
  if (rule.matchMode === 'any') {
    return rule.conditions.some((c) => evaluateCondition(c, ctx));
  }
  return rule.conditions.every((c) => evaluateCondition(c, ctx));
}

function applyAction(
  action: AutomationAction,
  plan: AutomationExecutionPlan,
  ruleName: string,
  ctx: AutomationEvaluationContext
): void {
  switch (action.type) {
    case 'set_category':
      if (action.value) {
        plan.ticketPatch.categorySlug = action.value.trim();
        plan.events.push(`Rule "${ruleName}" set category to ${action.value.trim()}`);
      }
      break;
    case 'set_priority':
      if (action.value && (SUPPORT_PRIORITIES as readonly string[]).includes(action.value)) {
        plan.ticketPatch.priority = action.value as SupportTicketPriority;
        plan.events.push(`Rule "${ruleName}" set priority to ${action.value}`);
      }
      break;
    case 'set_status':
      if (action.value && (SUPPORT_STATUSES as readonly string[]).includes(action.value)) {
        plan.ticketPatch.status = action.value as SupportTicketStatus;
        plan.events.push(`Rule "${ruleName}" set status to ${action.value}`);
      }
      break;
    case 'add_tag':
      if (action.value) {
        const tag = action.value.trim().toLowerCase().slice(0, 40);
        if (tag && !plan.tagsToAdd.includes(tag)) {
          plan.tagsToAdd.push(tag);
          plan.events.push(`Rule "${ruleName}" added tag "${tag}"`);
        }
      }
      break;
    case 'assign_admin':
      if (action.value && action.value.includes('@')) {
        const email = action.value.trim().toLowerCase();
        plan.ticketPatch.assigneeEmail = email;
        plan.ticketPatch.assigneeName = email.split('@')[0];
        plan.events.push(`Rule "${ruleName}" assigned ticket to ${email}`);
      }
      break;
    case 'flag_duplicate':
      if (ctx.recentDuplicateTicket && ctx.recentDuplicateTicket.id !== ctx.ticket.id) {
        plan.duplicateOfTicketId = ctx.recentDuplicateTicket.id;
        if (!plan.tagsToAdd.includes('possible-duplicate')) {
          plan.tagsToAdd.push('possible-duplicate');
        }
        plan.events.push(
          `Rule "${ruleName}" flagged possible duplicate of ${ctx.recentDuplicateTicket.ticketNumber}`
        );
      }
      break;
    case 'notify_admins':
      plan.notifyAdmins = true;
      plan.notifyReason = action.value || `Triggered by automation rule "${ruleName}"`;
      plan.events.push(`Rule "${ruleName}" queued admin notification`);
      break;
    case 'reopen_ticket':
      if (ctx.ticket.status === 'resolved' || ctx.ticket.status === 'closed') {
        plan.ticketPatch.status = 'open';
        plan.ticketPatch.reopenedCount = (ctx.ticket.reopenedCount || 0) + 1;
        plan.ticketPatch.resolvedAt = null;
        plan.ticketPatch.closedAt = null;
        plan.events.push(`Rule "${ruleName}" reopened ticket`);
      }
      break;
    case 'escalate_ticket':
      plan.ticketPatch.status = 'escalated';
      if (ctx.ticket.priority !== 'critical') {
        plan.ticketPatch.priority = 'urgent';
      }
      plan.notifyAdmins = true;
      plan.notifyReason = action.value || `Ticket escalated by rule "${ruleName}"`;
      plan.events.push(`Rule "${ruleName}" escalated ticket`);
      break;
  }
}

export function runAutomationRules(
  rules: SupportAutomationRule[],
  ctx: AutomationEvaluationContext
): AutomationExecutionPlan {
  const plan: AutomationExecutionPlan = {
    matchedRuleIds: [],
    matchedRuleNames: [],
    ticketPatch: {},
    tagsToAdd: [],
    notifyAdmins: false,
    duplicateOfTicketId: null,
    events: []
  };

  const ordered = [...rules].sort((a, b) => a.priorityOrder - b.priorityOrder);

  for (const rule of ordered) {
    if (!evaluateRule(rule, ctx)) continue;
    plan.matchedRuleIds.push(rule.id);
    plan.matchedRuleNames.push(rule.name);
    for (const action of rule.actions || []) {
      applyAction(action, plan, rule.name, ctx);
    }
  }

  // Deterministic built-in safety invariant: customer reply to resolved/closed reopens the ticket
  if (
    ctx.trigger === 'customer_replied' &&
    !plan.ticketPatch.status &&
    (ctx.ticket.status === 'resolved' || ctx.ticket.status === 'closed')
  ) {
    plan.ticketPatch.status = 'open';
    plan.ticketPatch.reopenedCount = (ctx.ticket.reopenedCount || 0) + 1;
    plan.ticketPatch.resolvedAt = null;
    plan.ticketPatch.closedAt = null;
    plan.events.push('Automatically reopened ticket upon customer reply');
  }

  // Deterministic SLA breach escalation check
  if (ctx.trigger === 'sla_check') {
    const nowMs = (ctx.now || new Date()).getTime();
    const openStatuses = new Set(['new', 'open', 'in_progress', 'waiting_internal']);
    if (
      openStatuses.has(ctx.ticket.status) &&
      !ctx.ticket.firstRespondedAt &&
      ctx.ticket.slaFirstResponseDue &&
      new Date(ctx.ticket.slaFirstResponseDue).getTime() < nowMs
    ) {
      plan.ticketPatch.status = 'escalated';
      if (!plan.tagsToAdd.includes('sla-breached')) {
        plan.tagsToAdd.push('sla-breached');
      }
      plan.notifyAdmins = true;
      plan.notifyReason = 'First-response SLA overdue';
      plan.events.push('Escalated due to overdue first-response SLA');
    }
  }

  if (plan.tagsToAdd.length > 0) {
    plan.ticketPatch.tags = Array.from(new Set([...(ctx.ticket.tags || []), ...plan.tagsToAdd]));
  }

  return plan;
}

export function buildDefaultSuggestedRules(createdByEmail: string): Array<
  Omit<SupportAutomationRule, 'id' | 'createdAt' | 'updatedAt' | 'lastTriggeredAt' | 'triggerCount'>
> {
  return [
    {
      name: 'Categorize Copyright & DMCA',
      description: 'Routes DMCA and copyright takedown requests directly to urgent priority and notifies admins.',
      isEnabled: true,
      priorityOrder: 10,
      trigger: 'ticket_created',
      matchMode: 'any',
      conditions: [
        { field: 'subject', operator: 'contains', value: 'dmca' },
        { field: 'subject', operator: 'contains', value: 'copyright' },
        { field: 'categorySlug', operator: 'equals', value: 'copyright_dmca' }
      ],
      actions: [
        { type: 'set_category', value: 'copyright_dmca' },
        { type: 'set_priority', value: 'urgent' },
        { type: 'add_tag', value: 'legal-review' },
        { type: 'notify_admins', value: 'Urgent DMCA/Copyright request requires review' }
      ],
      createdByEmail
    },
    {
      name: 'Escalate Security Vulnerabilities',
      description: 'Flags security and compromise reports as critical and alerts administrators.',
      isEnabled: true,
      priorityOrder: 20,
      trigger: 'ticket_created',
      matchMode: 'any',
      conditions: [
        { field: 'categorySlug', operator: 'equals', value: 'security' },
        { field: 'subject', operator: 'contains', value: 'vulnerability' },
        { field: 'subject', operator: 'contains', value: 'hacked' }
      ],
      actions: [
        { type: 'set_priority', value: 'critical' },
        { type: 'add_tag', value: 'security' },
        { type: 'notify_admins', value: 'Critical security ticket received' }
      ],
      createdByEmail
    },
    {
      name: 'Flag Recent Duplicates',
      description: 'Tags tickets from the same email with the same normalized subject within 24 hours.',
      isEnabled: true,
      priorityOrder: 30,
      trigger: 'ticket_created',
      matchMode: 'all',
      conditions: [],
      actions: [{ type: 'flag_duplicate' }],
      createdByEmail
    },
    {
      name: 'Reopen on Customer Reply',
      description: 'Automatically reopens resolved or closed tickets when the customer sends a follow-up.',
      isEnabled: true,
      priorityOrder: 40,
      trigger: 'customer_replied',
      matchMode: 'any',
      conditions: [
        { field: 'status', operator: 'equals', value: 'resolved' },
        { field: 'status', operator: 'equals', value: 'closed' }
      ],
      actions: [
        { type: 'reopen_ticket' },
        { type: 'notify_admins', value: 'Customer replied to a previously resolved ticket' }
      ],
      createdByEmail
    }
  ];
}
