import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const search = async (Model: any, req: Request, res: Response) => {
  const fieldsArray = req.query.fields ? String(req.query.fields).split(',') : ['name'];
  const q = String(req.query.q ?? '');

  const andClauses: Record<string, unknown>[] = [{ removed: false }];
  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }

  if (q.trim() !== '') {
    andClauses.push({
      $or: fieldsArray.map((field) => ({
        [field]: { $regex: new RegExp(q, 'i') },
      })),
    });
  }

  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

  const results = await Model.find(query).sort({ created: -1 }).limit(30).exec();

  if (results.length >= 1) {
    return res.status(200).json({
      success: true,
      result: results,
      message: 'Successfully found all documents',
    });
  } else {
    return res
      .status(202)
      .json({
        success: false,
        result: [],
        message: 'No document found by this request',
      })
      .end();
  }
};

module.exports = search;

export {};
