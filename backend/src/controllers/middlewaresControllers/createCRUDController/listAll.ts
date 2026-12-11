import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const listAll = async (Model: any, req: Request, res: Response) => {
  const sort = req.query.sort || 'desc';
  const enabled = req.query.enabled || undefined;

  const andClauses: Record<string, unknown>[] = [{ removed: false }];
  if (enabled !== undefined) {
    andClauses.push({ enabled });
  }
  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }

  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

  const result = await Model.find(query).sort({ created: sort }).populate().exec();

  if (result.length > 0) {
    return res.status(200).json({
      success: true,
      result,
      message: 'Successfully found all documents',
    });
  } else {
    return res.status(203).json({
      success: false,
      result: [],
      message: 'Collection is Empty',
    });
  }
};

module.exports = listAll;

export {};
