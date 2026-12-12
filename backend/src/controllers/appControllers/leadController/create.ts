const mongoose = require('mongoose');
const schema = require('./schemaValidate');
const { publishRealtimeEvent } = require('@/services/realtimeBus');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

module.exports = async (Model: any, req: Request, res: Response) => {
  const { error, value } = schema.validate(req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.details[0]?.message,
    });
  }

  const payload = { ...value };
  const clientId =
    typeof payload.client === 'object' && payload.client ? payload.client._id : payload.client;

  if (clientId) {
    payload.client = clientId;
    const ClientModel = mongoose.model('Client');
    const clientDoc = await ClientModel.findOne({ _id: clientId, removed: false }).exec();
    if (clientDoc) {
      if (!payload.company) payload.company = clientDoc.name;
      if (!payload.email && clientDoc.email) payload.email = clientDoc.email;
      if (!payload.phone && clientDoc.phone) payload.phone = clientDoc.phone;
      if (!payload.country && clientDoc.country) payload.country = clientDoc.country;
      if (!payload.address && clientDoc.address) payload.address = clientDoc.address;
    }
  } else {
    delete payload.client;
  }

  const admin = (req as AuthenticatedRequest).admin as any;
  const role = admin?.role || 'owner';
  const assignedRef =
    typeof payload.assigned === 'object' && payload.assigned ? payload.assigned._id : payload.assigned;
  const assignedId = role === 'owner' && assignedRef ? assignedRef : admin?._id;
  delete payload.assigned;

  const result = await new Model({
    ...payload,
    removed: false,
    createdBy: admin?._id,
    assigned: assignedId,
  }).save();

  publishRealtimeEvent({
    module: 'lead',
    action: '新建销售线索',
    title: `${admin?.name || '同事'} 新建了销售线索`,
    detail: result.company || result.firstName || '',
    targetId: String(result._id),
    link: '/lead',
    operatorId: admin?._id ? String(admin._id) : '',
    operatorName: admin?.name || '',
    targetRoles: ['owner', 'sales'],
    targetUserIds: assignedId ? [String(assignedId)] : undefined,
  });

  return res.status(200).json({
    success: true,
    result,
    message: 'Lead created successfully',
  });
};

export {};
