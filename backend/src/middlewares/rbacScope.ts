import type { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

export type UserRole = 'owner' | 'sales' | 'merchandiser';

const SALES_OWNED_MODELS = new Set(['Client', 'Lead', 'Quote', 'SalesOrder', 'Invoice', 'Payment']);
const MERCHANDISER_BLOCKED_MODELS = new Set(['Lead', 'Quote']);
const PI_CONFIRMED_STATUSES = [
  'confirmed',
  'in_production',
  'ready_to_ship',
  'balance_paid',
  'invoiced',
  'shipped',
];

/**
 * Returns a MongoDB query filter enforcing row-level visibility per role:
 * - owner (外贸经理): sees all records across the company
 * - sales (普通业务员): sees only records created by or assigned to themselves
 * - merchandiser (跟单/采购): sees fulfillment tasks, confirmed PIs, products, and shipping invoices;
 *   cannot see leads, quotes, or unconfirmed PI drafts
 */
export function buildScopeFilter(modelName: string, req: Request): Record<string, unknown> {
  const admin = (req as AuthenticatedRequest).admin as
    | { _id?: any; role?: UserRole }
    | undefined;
  const role: UserRole = admin?.role || 'owner';

  if (role === 'owner' || !admin?._id) {
    return {};
  }

  if (role === 'sales') {
    if (modelName === 'WorkTask') {
      return { $or: [{ assignee: admin._id }, { assignedBy: admin._id }] };
    }
    if (modelName === 'FulfillmentTask') {
      return { salesOwner: admin._id };
    }
    if (SALES_OWNED_MODELS.has(modelName)) {
      if (modelName === 'Client' || modelName === 'Lead') {
        return { $or: [{ createdBy: admin._id }, { assigned: admin._id }] };
      }
      return { createdBy: admin._id };
    }
    return {};
  }

  if (role === 'merchandiser') {
    if (modelName === 'WorkTask') {
      return { $or: [{ assignee: admin._id }, { assignedBy: admin._id }] };
    }
    if (MERCHANDISER_BLOCKED_MODELS.has(modelName)) {
      return { _id: null };
    }
    if (modelName === 'SalesOrder') {
      return { status: { $in: PI_CONFIRMED_STATUSES } };
    }
    return {};
  }

  return {};
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const admin = (req as AuthenticatedRequest).admin as
      | { _id?: any; role?: UserRole }
      | undefined;
    const role: UserRole = admin?.role || 'owner';
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        success: false,
        result: null,
        message: '无权限执行此操作',
      });
    }
    return next();
  };
}

module.exports = {
  buildScopeFilter,
  requireRoles,
  PI_CONFIRMED_STATUSES,
};
