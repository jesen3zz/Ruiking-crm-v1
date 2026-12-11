const mongoose = require('mongoose');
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
  } catch (err) {
    console.error('[auditLogger] Failed to write activity log:', (err as any)?.message || err);
  }
}

module.exports = { logActivity };
