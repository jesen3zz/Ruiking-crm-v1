import type { Request, Response } from 'express';
const { publishRealtimeEvent } = require('@/services/realtimeBus');

const MODEL_TO_MODULE: Record<string, string> = {
  Client: 'client',
  Lead: 'lead',
  Quote: 'quote',
  SalesOrder: 'pi',
  FulfillmentTask: 'fulfillment',
  Invoice: 'invoice',
  Product: 'product',
  Supplier: 'supplier',
};

const protectedFields = new Set([
  '_id',
  '__v',
  'removed',
  'created',
  'updated',
  'createdBy',
]);

const create = async (Model: any, req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Invalid create document',
    });
  }

  // Strip server-owned fields so clients cannot spoof them.
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!protectedFields.has(key)) {
      sanitized[key] = value;
    }
  }

  const admin = (req as any).admin;
  const role = admin?.role || 'owner';
  const now = new Date();
  const doc: Record<string, unknown> = {
    ...sanitized,
    removed: false,
    createdBy: admin?._id,
    created: now,
    updated: now,
  };

  if (Model.schema?.paths?.assigned) {
    if (role !== 'owner' || !sanitized.assigned) {
      doc.assigned = admin?._id;
    }
  }

  // Creating a new document in the collection
  const result = await new Model(doc).save();

  const mod = MODEL_TO_MODULE[Model.modelName];
  if (mod) {
    const assignedId =
      result.assigned && typeof result.assigned === 'object'
        ? String(result.assigned._id)
        : result.assigned
        ? String(result.assigned)
        : '';
    publishRealtimeEvent({
      module: mod,
      action: `新增${Model.modelName === 'Client' ? '客户' : Model.modelName === 'Lead' ? '线索' : '记录'}`,
      title: `${admin?.name || '同事'} 新增了${Model.modelName === 'Client' ? '客户' : '记录'}`,
      detail: result.name || result.firstName || '',
      targetId: String(result._id),
      link: mod === 'client' ? '/customer' : mod === 'lead' ? '/lead' : undefined,
      operatorId: admin?._id ? String(admin._id) : '',
      operatorName: admin?.name || '',
      targetRoles: ['owner', 'sales'],
      targetUserIds: assignedId ? [assignedId] : undefined,
    });
  }

  // Returning successfull response
  return res.status(200).json({
    success: true,
    result,
    message: 'Successfully Created the document in Model ',
  });
};

module.exports = create;

export {};
