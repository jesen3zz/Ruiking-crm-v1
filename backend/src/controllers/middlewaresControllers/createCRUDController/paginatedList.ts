import type { Request, Response } from 'express';
const { buildScopeFilter } = require('@/middlewares/rbacScope');

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const paginatedList = async (Model: any, req: Request, res: Response) => {
  const page = Number(req.query.page) || 1;
  const limit = parseInt(String(req.query.items ?? '10'), 10) || 10;
  const skip = page * limit - limit;

  const sortBy = (req.query.sortBy as string) || 'created';
  const rawSort = String(req.query.sortValue ?? '-1').toLowerCase();
  const sortValue: 1 | -1 = rawSort === '1' || rawSort === 'asc' ? 1 : -1;
  const filter = req.query.filter as string | undefined;
  const equal = req.query.equal;

  const fieldsArray = req.query.fields ? String(req.query.fields).split(',') : [];

  const andClauses: Record<string, unknown>[] = [{ removed: false }];

  const scopeFilter = buildScopeFilter(Model.modelName, req);
  if (scopeFilter && Object.keys(scopeFilter).length > 0) {
    andClauses.push(scopeFilter);
  }

  if (fieldsArray.length > 0 && req.query.q) {
    andClauses.push({
      $or: fieldsArray.map((field) => ({
        [field]: { $regex: new RegExp(escapeRegExp(String(req.query.q ?? '')), 'i') },
      })),
    });
  }

  if (filter && equal !== undefined) {
    if (typeof equal === 'object') {
      return res.status(400).json({
        success: false,
        result: [],
        message: 'Invalid filter value',
      });
    }
    andClauses.push({ [filter as string]: equal });
  }

  const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

  const resultsPromise = Model.find(query)
    .skip(skip)
    .limit(limit)
    .sort({ [sortBy]: sortValue })
    .populate()
    .exec();

  const countPromise = Model.countDocuments(query);
  const [result, count] = await Promise.all([resultsPromise, countPromise]);

  const pages = Math.ceil(count / limit);
  const pagination = { page, pages, count };
  if (count > 0) {
    return res.status(200).json({
      success: true,
      result,
      pagination,
      message: 'Successfully found all documents',
    });
  } else {
    return res.status(203).json({
      success: true,
      result: [],
      pagination,
      message: 'Collection is Empty',
    });
  }
};

module.exports = paginatedList;

export {};
