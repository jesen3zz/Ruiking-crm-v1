const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
const { logActivity } = require('@/services/auditLogger');

const create = require('./create');
const summary = require('./summary');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

function modelController() {
  const Model = mongoose.model('Lead');
  const methods = createCRUDController('Lead');

  methods.create = (req: Request, res: Response) => create(Model, req, res);
  methods.summary = (req: Request, res: Response) => summary(Model, req, res);

  methods.addFollowUp = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Lead', req);
    const { content, nextFollowDate } = req.body || {};
    if (!content || !String(content).trim()) {
      return res.status(400).json({ success: false, result: null, message: '请填写跟进内容' });
    }
    const admin = (req as AuthenticatedRequest).admin as any;
    const logEntry = {
      content: String(content).trim(),
      nextFollowDate: nextFollowDate ? new Date(nextFollowDate) : undefined,
      createdByName: admin?.name || '业务员',
      createdAt: new Date(),
    };

    const result = await Model.findOneAndUpdate(
      { $and: [{ _id: req.params.id, removed: false }, scopeFilter] },
      {
        $push: { followUpLogs: { $each: [logEntry], $position: 0 } },
        $set: { updated: new Date() },
      },
      { new: true }
    ).exec();

    if (!result) {
      return res.status(404).json({ success: false, result: null, message: '未找到该线索' });
    }
    await logActivity(req, {
      module: 'lead',
      action: '记录线索跟进',
      targetId: String(result._id),
      targetLabel: result.client?.name || result.company || result.firstName,
      detail: String(content).trim().slice(0, 120),
    });
    return res.status(200).json({
      success: true,
      result,
      message: '跟进记录已保存',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
