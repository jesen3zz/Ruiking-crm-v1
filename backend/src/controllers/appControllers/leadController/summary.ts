import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

module.exports = async (Model: any, req: Request, res: Response) => {
  const scopeFilter = buildScopeFilter('Lead', req);
  const baseMatch = (extra: Record<string, unknown> = {}) => {
    const clauses: Record<string, unknown>[] = [{ removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) clauses.push(scopeFilter);
    if (Object.keys(extra).length > 0) clauses.push(extra);
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
  };

  const [total, newLeads, active, reached, interested, notInterested] = await Promise.all([
    Model.countDocuments(baseMatch()),
    Model.countDocuments(baseMatch({ status: 'new' })),
    Model.countDocuments(baseMatch({ status: { $ne: 'not interested' } })),
    Model.countDocuments(baseMatch({ status: 'reached' })),
    Model.countDocuments(baseMatch({ status: 'interested' })),
    Model.countDocuments(baseMatch({ status: 'not interested' })),
  ]);

  return res.status(200).json({
    success: true,
    result: { total, newLeads, active, reached, interested, notInterested },
    message: 'Successfully get summary of leads',
  });
};

export {};
