import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const remove = async (Model: any, req: Request, res: Response) => {
  const andClauses: Record<string, unknown>[] = [{ _id: req.params.id, removed: false }];
  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }
  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

  const result = await Model.findOneAndUpdate(
    query,
    { $set: { removed: true } },
    { new: true }
  ).exec();
  if (!result) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No document found ',
    });
  } else {
    return res.status(200).json({
      success: true,
      result,
      message: 'Successfully Deleted the document ',
    });
  }
};

module.exports = remove;

export {};
