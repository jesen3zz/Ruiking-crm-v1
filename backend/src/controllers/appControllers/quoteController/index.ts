const mongoose = require('mongoose');
const { generate: uniqueId } = require('shortid');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
const { calculate } = require('@/helpers');
const { increaseBySettingKey } = require('@/middlewares/settings');
const { buildTradeDocumentWorkbook } = require('@/services/piExcelExport');
const { generateTradePdfBuffer } = require('@/services/piPdfExport');
const { getTradeProfile, resolveBankAccount } = require('@/services/tradeProfileService');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const ProductModel = mongoose.model('Product');
const resolveRef = (ref: any) => (typeof ref === 'object' && ref ? ref._id : ref);

const processItems = async (items: any[], exchangeRate = 7.2, markupFactor = 1.1) => {
  let subTotal = 0;
  let totalCbm = 0;
  let totalGw = 0;
  const processedItems = [];

  for (const item of items) {
    const quantity = Number(item.quantity || 1);
    let itemName = item.itemName || '';
    let model = item.model || '';
    let image = item.image || '';
    let specification = item.specification || item.description || '';
    let pkgL = Number(item.pkgL || 0);
    let pkgW = Number(item.pkgW || 0);
    let pkgH = Number(item.pkgH || 0);
    let cbmPerUnit = Number(item.cbmPerUnit || 0);
    let gwPerUnit = Number(item.gwPerUnit || 0);
    let categoryMajor = item.categoryMajor || '';
    let categoryMinor = item.categoryMinor || '';
    let supplyType = item.supplyType || 'self_produced';
    let supplierName = item.supplierName || '';
    let supplierModel = item.supplierModel || '';
    let moq = Number(item.moq || 1);
    let purchasePriceRmb = Number(item.purchasePriceRmb || 0);
    let price = item.price !== undefined && item.price !== null ? Number(item.price) : 0;
    let productSnapshot: any = undefined;
    let productId: any = undefined;

    const productRef = resolveRef(item.product);
    if (productRef) {
      const prod: any = await ProductModel.findOne({ _id: productRef, removed: false }).exec();
      if (prod) {
        productId = prod._id;
        model = model || prod.sku || '';
        itemName = itemName || prod.nameEn || prod.name || '';
        image = image || prod.image || '';
        specification = specification || prod.specificationEn || prod.description || '';
        pkgL = pkgL || prod.pkgLengthMm || 0;
        pkgW = pkgW || prod.pkgWidthMm || 0;
        pkgH = pkgH || prod.pkgHeightMm || 0;
        cbmPerUnit = cbmPerUnit || prod.cbmPerUnit || 0;
        gwPerUnit = gwPerUnit || prod.gwPerUnitKg || 0;
        categoryMajor = categoryMajor || prod.categoryMajor || prod.category?.name || '';
        categoryMinor = categoryMinor || prod.categoryMinor || '';
        supplyType = item.supplyType || prod.supplyType || 'self_produced';

        const defSup =
          (prod.suppliers || []).find((s: any) => s.supplierName === supplierName) ||
          (prod.suppliers || []).find((s: any) => s.isDefault) ||
          (prod.suppliers || [])[0];
        if (defSup) {
          supplierName = supplierName || defSup.supplierName || '';
          supplierModel = supplierModel || defSup.supplierModel || '';
          moq = item.moq || defSup.moq || prod.moq || 1;
          purchasePriceRmb = purchasePriceRmb || defSup.purchasePriceRmb || prod.costPrice || 0;
        } else {
          purchasePriceRmb = purchasePriceRmb || prod.costPrice || 0;
        }

        if (item.price === undefined || item.price === null) {
          price = prod.price || 0;
        }
        productSnapshot = { name: prod.nameEn || prod.name, price: prod.price, sku: prod.sku };
      }
    }

    if (cbmPerUnit === 0 && pkgL > 0 && pkgW > 0 && pkgH > 0) {
      cbmPerUnit = Number(((pkgL * pkgW * pkgH) / 1_000_000_000).toFixed(4));
    }

    const suggestedPriceUsd =
      purchasePriceRmb > 0 && exchangeRate > 0
        ? Number(((purchasePriceRmb / exchangeRate) * markupFactor).toFixed(2))
        : price;

    const itemTotal = Number(calculate.multiply(quantity, price));
    const rowCbm = Number((cbmPerUnit * quantity).toFixed(4));
    const rowGw = Number((gwPerUnit * quantity).toFixed(2));

    processedItems.push({
      lineId: item.lineId || uniqueId(),
      product: productId,
      productSnapshot,
      image,
      model,
      itemName,
      description: item.description || specification,
      specification,
      pkgL,
      pkgW,
      pkgH,
      cbmPerUnit,
      gwPerUnit,
      totalCbm: rowCbm,
      totalGw: rowGw,
      unit: item.unit || 'Unit',
      quantity,
      price,
      total: itemTotal,
      categoryMajor,
      categoryMinor,
      supplyType,
      supplierName,
      supplierModel,
      moq,
      purchasePriceRmb,
      suggestedPriceUsd,
    });

    subTotal = Number(calculate.add(subTotal, itemTotal));
    totalCbm = Number((totalCbm + rowCbm).toFixed(4));
    totalGw = Number((totalGw + rowGw).toFixed(2));
  }

  return { processedItems, subTotal, totalCbm, totalGw };
};

function modelController() {
  const Model = mongoose.model('Quote');
  const methods = createCRUDController('Quote');

  methods.create = async (req: Request, res: Response) => {
    const body = req.body || {};
    const items = body.items || [];
    if (!body.client) {
      return res.status(400).json({ success: false, result: null, message: '请选择客户' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: '请至少选择一款产品' });
    }

    const exchangeRate = Number(body.exchangeRate || 7.2) || 7.2;
    const markupFactor = Number(body.markupFactor || 1.1) || 1.1;
    const { processedItems, subTotal, totalCbm, totalGw } = await processItems(
      items,
      exchangeRate,
      markupFactor
    );

    const taxRate = Number(body.taxRate || 0);
    const discount = Number(body.discount || 0);
    const taxTotal = Number(calculate.multiply(subTotal, taxRate / 100));
    const total = Math.max(0, Number(calculate.sub(calculate.add(subTotal, taxTotal), discount)));

    let nextNumber = body.number;
    if (!nextNumber) {
      const lastDoc = await Model.findOne({ removed: false }).sort({ number: -1 }).select('number').exec();
      nextNumber = (lastDoc?.number || 0) + 1;
    }

    const admin = (req as AuthenticatedRequest).admin as any;
    const now = new Date();
    const validDays = Number(body.validDays || 15);
    const quoteDate = body.date ? new Date(body.date) : now;
    const expiredDate = body.expiredDate
      ? new Date(body.expiredDate)
      : new Date(quoteDate.getTime() + validDays * 24 * 3600 * 1000);

    const currency = body.currency || 'USD';
    const profile = await getTradeProfile();
    const selectedBank = body.bankAccountId
      ? resolveBankAccount(profile, body.bankAccountId, currency)
      : resolveBankAccount(profile, undefined, currency);

    const result = await new Model({
      client: resolveRef(body.client),
      lead: resolveRef(body.lead) || undefined,
      number: nextNumber,
      year: body.year || now.getFullYear(),
      quoteCode:
        body.quoteCode || `QT-${now.getFullYear()}-${String(nextNumber).padStart(4, '0')}`,
      date: quoteDate,
      expiredDate,
      validDays,
      tradeTerm:
        body.tradeTerm ||
        profile.defaultTradeTerm ||
        'EXW: RUIKING Facility, No.19 Runke Road, Zhongxin Town, District, ZengCheng Guangzhou, China.',
      exchangeRate,
      markupFactor,
      fromName: body.fromName || admin?.name || '',
      fromPhone: body.fromPhone || '',
      fromEmail: body.fromEmail || admin?.email || '',
      clientCode: body.clientCode || '',
      items: processedItems,
      taxRate,
      subTotal,
      taxTotal,
      total,
      totalCbm,
      totalGw,
      currency,
      discount,
      bankAccountId: selectedBank?.id || body.bankAccountId || '',
      bankAccountSnapshot: selectedBank || undefined,
      status: body.status || 'draft',
      notes: body.notes || '',
      createdBy: admin?._id,
    }).save();

    await Model.findByIdAndUpdate(result._id, { pdf: 'quote-' + result._id + '.pdf' }).exec();
    increaseBySettingKey({ settingKey: 'last_quote_number' });

    await logActivity(req, {
      module: 'quote',
      action: '新建选品报价表',
      targetId: String(result._id),
      targetLabel: result.quoteCode || `QT-${result.year}-${result.number}`,
      detail: `共 ${processedItems.length} 款产品，总额 $${total.toFixed(2)}`,
    });

    return res.status(200).json({
      success: true,
      result,
      message: '报价表创建成功',
    });
  };

  methods.update = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Quote', req);
    const previousQuote = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    });
    if (!previousQuote) {
      return res.status(404).json({ success: false, result: null, message: '未找到该报价表' });
    }

    const body = req.body || {};
    const items = body.items || [];
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: '请至少保留一款产品' });
    }

    const exchangeRate = Number(body.exchangeRate || previousQuote.exchangeRate || 7.2) || 7.2;
    const markupFactor = Number(body.markupFactor || previousQuote.markupFactor || 1.1) || 1.1;
    const { processedItems, subTotal, totalCbm, totalGw } = await processItems(
      items,
      exchangeRate,
      markupFactor
    );

    const taxRate = Number(body.taxRate ?? previousQuote.taxRate ?? 0);
    const discount = Number(body.discount ?? previousQuote.discount ?? 0);
    const taxTotal = Number(calculate.multiply(subTotal, taxRate / 100));
    const total = Math.max(0, Number(calculate.sub(calculate.add(subTotal, taxTotal), discount)));

    const nextCurrency = body.currency || previousQuote.currency || 'USD';
    let bankAccountId = previousQuote.bankAccountId || '';
    let bankAccountSnapshot = previousQuote.bankAccountSnapshot;
    if (body.bankAccountId !== undefined) {
      const profile = await getTradeProfile();
      const resolved = resolveBankAccount(profile, body.bankAccountId, nextCurrency);
      bankAccountId = resolved?.id || body.bankAccountId || '';
      bankAccountSnapshot = resolved || undefined;
    }

    const result = await Model.findByIdAndUpdate(
      previousQuote._id,
      {
        $set: {
          client: resolveRef(body.client) || resolveRef(previousQuote.client),
          lead: resolveRef(body.lead) || undefined,
          quoteCode: body.quoteCode ?? previousQuote.quoteCode,
          date: body.date ? new Date(body.date) : previousQuote.date,
          expiredDate: body.expiredDate ? new Date(body.expiredDate) : previousQuote.expiredDate,
          validDays: Number(body.validDays ?? previousQuote.validDays ?? 15),
          tradeTerm: body.tradeTerm ?? previousQuote.tradeTerm,
          exchangeRate,
          markupFactor,
          fromName: body.fromName ?? previousQuote.fromName,
          fromPhone: body.fromPhone ?? previousQuote.fromPhone,
          fromEmail: body.fromEmail ?? previousQuote.fromEmail,
          clientCode: body.clientCode ?? previousQuote.clientCode,
          items: processedItems,
          taxRate,
          subTotal,
          taxTotal,
          total,
          totalCbm,
          totalGw,
          currency: nextCurrency,
          discount,
          bankAccountId,
          bankAccountSnapshot,
          status: body.status || previousQuote.status,
          notes: body.notes ?? previousQuote.notes,
          updated: new Date(),
        },
      },
      { new: true }
    ).exec();

    return res.status(200).json({
      success: true,
      result,
      message: '报价表已更新',
    });
  };

  methods.delete = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Quote', req);
    const deletedQuote = await Model.findOneAndUpdate(
      { $and: [{ _id: req.params.id, removed: false }, scopeFilter] },
      { $set: { removed: true } }
    ).exec();

    if (!deletedQuote) {
      return res.status(404).json({ success: false, result: null, message: '未找到该报价表' });
    }
    return res.status(200).json({ success: true, result: deletedQuote, message: '报价表已删除' });
  };

  // Convert Quote (optionally only selected lineIds) -> Draft PI (SalesOrder)
  methods.convert = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Quote', req);
    const quote: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!quote) {
      return res.status(404).json({ success: false, result: null, message: '未找到该报价表' });
    }

    const selectedLineIds: string[] = Array.isArray(req.body?.selectedLineIds)
      ? req.body.selectedLineIds
      : [];

    const sourceItems =
      selectedLineIds.length > 0
        ? (quote.items || []).filter((it: any) =>
            selectedLineIds.includes(String(it.lineId || it._id))
          )
        : quote.items || [];

    if (sourceItems.length === 0) {
      return res.status(400).json({ success: false, result: null, message: '请至少选择一款产品转入 PI' });
    }

    const SalesOrderModel = mongoose.model('SalesOrder');
    const lastOrder = await SalesOrderModel.findOne({ removed: false })
      .sort({ number: -1 })
      .select('number')
      .exec();
    const nextNumber = (lastOrder?.number || 0) + 1;

    let subTotal = 0;
    let totalCbm = 0;
    let totalGw = 0;
    const piItems = sourceItems.map((item: any) => {
      const qty = Number(item.quantity || 1);
      const price = Number(item.price || 0);
      const rowTotal = Number((qty * price).toFixed(2));
      const rowCbm = Number(((item.cbmPerUnit || 0) * qty).toFixed(4));
      const rowGw = Number(((item.gwPerUnit || 0) * qty).toFixed(2));
      subTotal += rowTotal;
      totalCbm += rowCbm;
      totalGw += rowGw;

      return {
        lineId: uniqueId(),
        product: resolveRef(item.product),
        productSnapshot: item.productSnapshot
          ? {
              name: item.productSnapshot.name,
              price: item.productSnapshot.price,
              sku: item.productSnapshot.sku,
            }
          : undefined,
        image: item.image || '',
        model: item.model || '',
        itemName: item.itemName,
        description: item.description || item.specification || '',
        specification: item.specification || item.description || '',
        pkgL: item.pkgL || 0,
        pkgW: item.pkgW || 0,
        pkgH: item.pkgH || 0,
        cbmPerUnit: item.cbmPerUnit || 0,
        gwPerUnit: item.gwPerUnit || 0,
        totalCbm: rowCbm,
        totalGw: rowGw,
        unit: item.unit || 'Unit',
        quantity: qty,
        price,
        total: rowTotal,
        categoryMajor: item.categoryMajor || '',
        categoryMinor: item.categoryMinor || '',
        supplyType: item.supplyType || 'self_produced',
        supplierName: item.supplierName || '',
        supplierModel: item.supplierModel || '',
        moq: item.moq || 1,
        purchasePriceRmb: item.purchasePriceRmb || 0,
        suggestedPriceUsd: item.suggestedPriceUsd || price,
      };
    });

    const total = Number(subTotal.toFixed(2));
    const depositPercent = 30;
    const depositAmount = Number(((total * depositPercent) / 100).toFixed(2));
    const now = new Date();

    const piResult = await new SalesOrderModel({
      createdBy: (req as AuthenticatedRequest).admin?._id || resolveRef(quote.createdBy),
      sourceQuote: quote._id,
      number: nextNumber,
      year: now.getFullYear(),
      piCode: `RKPI${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(nextNumber).padStart(2, '0')}`,
      version: 1,
      date: now,
      expiredDate: quote.expiredDate || new Date(now.getTime() + 15 * 24 * 3600 * 1000),
      validDays: quote.validDays || 15,
      tradeTerm: quote.tradeTerm,
      exchangeRate: quote.exchangeRate || 7.2,
      markupFactor: quote.markupFactor || 1.1,
      fromName: quote.fromName || '',
      fromPhone: quote.fromPhone || '',
      fromEmail: quote.fromEmail || '',
      clientCode: quote.clientCode || '',
      client: resolveRef(quote.client),
      items: piItems,
      taxRate: 0,
      subTotal: total,
      taxTotal: 0,
      total,
      totalCbm: Number(totalCbm.toFixed(4)),
      totalGw: Number(totalGw.toFixed(2)),
      currency: quote.currency && quote.currency !== 'NA' ? quote.currency : 'USD',
      discount: 0,
      bankAccountId: quote.bankAccountId || '',
      bankAccountSnapshot: quote.bankAccountSnapshot || undefined,
      depositPercent,
      depositAmount,
      status: 'draft',
      notes: quote.notes || '',
    }).save();

    await Model.findByIdAndUpdate(quote._id, { status: 'accepted' }).exec();

    await logActivity(req, {
      module: 'pi',
      action: '从报价单选品转 PI',
      targetId: String(piResult._id),
      piId: String(piResult._id),
      targetLabel: piResult.piCode || `PI-${piResult.year}-${piResult.number}`,
      detail: `来源报价 ${quote.quoteCode || quote.number}，选入 ${piItems.length} 款产品，总额 $${total.toFixed(2)}`,
    });

    return res.status(200).json({
      success: true,
      result: piResult,
      message: `已将 ${piItems.length} 款产品转入形式发票 (PI) 草稿`,
    });
  };

  methods.exportExcel = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Quote', req);
    const quote: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!quote) {
      return res.status(404).json({ success: false, result: null, message: '未找到该报价表' });
    }
    const includeInternal = req.query.internal === '1';
    const wb = await buildTradeDocumentWorkbook(quote, 'QUOTATION', includeInternal);
    const fileName = `${quote.quoteCode || `QT-${quote.year}-${quote.number}`}${includeInternal ? '_INTERNAL' : ''}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    await wb.xlsx.write(res);
    res.end();
  };

  methods.exportPdf = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Quote', req);
    const quote: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!quote) {
      return res.status(404).json({ success: false, result: null, message: '未找到该报价表' });
    }
    const buffer = await generateTradePdfBuffer(quote, 'QUOTATION');
    const fileName = `${quote.quoteCode || `QT-${quote.year}-${quote.number}`}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.send(buffer);
  };

  methods.mail = async (_req: Request, res: Response) => {
    return res.status(200).json({
      success: false,
      result: null,
      message: '请使用导出 Excel/PDF 后发送给客户',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
