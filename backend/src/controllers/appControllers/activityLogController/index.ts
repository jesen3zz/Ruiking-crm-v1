const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

function modelController() {
  const Model = mongoose.model('ActivityLog');
  const methods = createCRUDController('ActivityLog');

  methods.list = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    const role = admin?.role || 'owner';
    const limit = Math.min(200, Math.max(10, Number(req.query.items || 50)));
    const page = Math.max(1, Number(req.query.page || 1));
    const skip = (page - 1) * limit;

    const andClauses: any[] = [{ removed: false }];
    // Owner sees all company operations; sales & merchandiser see their own operations
    if (role !== 'owner' && admin?._id) {
      andClauses.push({ operator: admin._id });
    }
    if (req.query.module) {
      andClauses.push({ module: String(req.query.module) });
    }
    if (req.query.piId) {
      andClauses.push({ piId: String(req.query.piId) });
    }
    if (req.query.q && String(req.query.q).trim()) {
      const re = new RegExp(String(req.query.q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      andClauses.push({
        $or: [
          { operatorName: re },
          { action: re },
          { targetLabel: re },
          { detail: re },
        ],
      });
    }

    const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
    const [result, count] = await Promise.all([
      Model.find(query).sort({ created: -1 }).skip(skip).limit(limit).exec(),
      Model.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      result,
      pagination: { page, pages: Math.ceil(count / limit), count },
      message: '操作日志加载成功',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
