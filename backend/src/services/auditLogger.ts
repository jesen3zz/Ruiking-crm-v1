const mongoose = require('mongoose');
const { publishRealtimeEvent } = require('@/services/realtimeBus');
import type { Request } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

export interface ActivityPayload {
  module:
    | 'client'
    | 'lead'
    | 'product'
    | 'supplier'
    | 'quote'
    | 'pi'
    | 'fulfillment'
    | 'invoice'
    | 'task'
    | 'admin'
    | 'settings';
  action: string;
  targetId?: string;
  piId?: string;
  targetLabel?: string;
  detail?: string;
}

export async function logActivity(req: Request, payload: ActivityPayload) {
  try {
    const ActivityLog = mongoose.model('ActivityLog');
    const admin = (req as AuthenticatedRequest).admin as any;
    await new ActivityLog({
      removed: false,
      operator: admin?._id,
      operatorName: admin?.name || '管理员',
      operatorEmail: admin?.email || '',
      operatorRole: admin?.role || 'owner',
      module: payload.module,
      action: payload.action,
      targetId: payload.targetId ? String(payload.targetId) : '',
      piId: payload.piId ? String(payload.piId) : '',
      targetLabel: payload.targetLabel || '',
      detail: payload.detail || '',
      created: new Date(),
    }).save();

    // WorkTask controller publishes precision-targeted SSE events directly
    if (payload.module === 'task') {
      return;
    }

    // Push real-time SSE event to relevant teammates
    const targetUserIds: string[] = [];
    if (payload.piId && mongoose.isValidObjectId(payload.piId)) {
      try {
        const SalesOrder = mongoose.model('SalesOrder');
        const piDoc: any = await SalesOrder.findById(payload.piId).select('createdBy').lean().exec();
        if (piDoc?.createdBy) {
          const ownerId =
            typeof piDoc.createdBy === 'object' ? String(piDoc.createdBy._id) : String(piDoc.createdBy);
          if (ownerId) targetUserIds.push(ownerId);
        }
      } catch {
        // ignore lookup errors
      }
    }

    const isFulfillmentPush =
      payload.module === 'fulfillment' ||
      (payload.module === 'pi' &&
        (payload.action.includes('推跟单') ||
          payload.action.includes('升版') ||
          payload.action.includes('定金') ||
          payload.action.includes('尾款') ||
          payload.action.includes('发货'))) ||
      payload.module === 'invoice';

    const targetRoles: string[] = ['owner'];
    if (isFulfillmentPush) targetRoles.push('merchandiser');
    if (['pi', 'fulfillment', 'invoice', 'lead', 'client', 'quote', 'product'].includes(payload.module)) {
      targetRoles.push('sales');
    }

    const link =
      payload.module === 'fulfillment'
        ? '/fulfillment'
        : payload.piId
        ? `/salesorder?piId=${payload.piId}`
        : payload.module === 'lead'
        ? '/lead'
        : payload.module === 'client'
        ? '/customer'
        : payload.module === 'quote'
        ? '/quote'
        : payload.module === 'invoice'
        ? '/invoice'
        : undefined;

    const level: 'info' | 'success' | 'warning' | 'error' =
      payload.action.includes('变更') || payload.action.includes('升版')
        ? 'warning'
        : payload.action.includes('推跟单') || payload.action.includes('尾款')
        ? 'warning'
        : payload.action.includes('完成') || payload.action.includes('发货') || payload.action.includes('发票')
        ? 'success'
        : 'info';

    publishRealtimeEvent({
      module: payload.module,
      action: payload.action,
      title: `${admin?.name || '同事'} · ${payload.action}`,
      detail: [payload.targetLabel, payload.detail].filter(Boolean).join(' — '),
      targetId: payload.targetId ? String(payload.targetId) : undefined,
      piId: payload.piId ? String(payload.piId) : undefined,
      targetLabel: payload.targetLabel || '',
      link,
      level,
      operatorId: admin?._id ? String(admin._id) : '',
      operatorName: admin?.name || '管理员',
      operatorRole: admin?.role || 'owner',
      targetRoles,
      targetUserIds: targetUserIds.length > 0 ? targetUserIds : undefined,
    });
  } catch (err) {
    console.error('[auditLogger] Failed to write activity log:', (err as any)?.message || err);
  }
}

module.exports = { logActivity };
