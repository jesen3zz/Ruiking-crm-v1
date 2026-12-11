import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const protectedFields = new Set(['_id', '__v', 'removed', 'created', 'updated', 'createdBy']);

const containsMongoOperator = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.some(containsMongoOperator);
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, nestedValue]) =>
        key.startsWith('$') || key.includes('.') || containsMongoOperator(nestedValue)
    );
  }
  return false;
};

const update = async (Model: any, req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || containsMongoOperator(body)) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Invalid update document',
    });
  }

  const allowedFields = new Set(
    Object.keys(Model.schema.paths)
      .map((path) => path.split('.')[0])
      .filter((field) => !protectedFields.has(field))
  );
  const updates: Record<string, unknown> = Object.fromEntries(
    Object.entries(body).filter(([field]) => allowedFields.has(field))
  );
  updates.updated = new Date();

  const andClauses: Record<string, unknown>[] = [{ _id: req.params.id, removed: false }];
  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }
  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

  const result = await Model.findOneAndUpdate(
    query,
    { $set: updates },
    {
      new: true,
      runValidators: true,
    }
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
      message: 'we update this document ',
    });
  }
};

module.exports = update;

export {};
