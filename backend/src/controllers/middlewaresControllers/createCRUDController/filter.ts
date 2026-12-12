import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const filter = async (Model: any, req: Request, res: Response) => {
  if (req.query.filter === undefined || req.query.equal === undefined) {
    return res.status(403).json({
      success: false,
      result: null,
      message: 'filter not provided correctly',
    });
  }
  const andClauses: Record<string, unknown>[] = [
    { removed: false },
    { [String(req.query.filter)]: req.query.equal },
  ];
  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }
  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
  const result = await Model.find(query).exec();
  if (!result) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No document found ',
    });
  } else {
    // Return success resposne
    return res.status(200).json({
      success: true,
      result,
      message: 'Successfully found all documents  ',
    });
  }
};

module.exports = filter;

export {};
