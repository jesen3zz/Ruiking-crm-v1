const mongoose = require('mongoose');
const { generate: uniqueId } = require('shortid');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter, PI_CONFIRMED_STATUSES } = require('@/middlewares/rbacScope');
const { calculate } = require('@/helpers');
const { increaseBySettingKey } = require('@/middlewares/settings');
const { buildTradeDocumentWorkbook } = require('@/services/piExcelExport');
const { generateTradePdfBuffer } = require('@/services/piPdfExport');
const { generatePackingListPdfBuffer } = require('@/services/fulfillmentExport');
const { getTradeProfile, resolveBankAccount } = require('@/services/tradeProfileService');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const ProductModel = mongoose.model('Product');
const InvoiceModel = mongoose.model('Invoice');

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

const syncFulfillmentTasksForPI = async (piDoc: any, isRevision = false) => {
  const FulfillmentTask = mongoose.model('FulfillmentTask');
  const existingTasks = await FulfillmentTask.find({ pi: piDoc._id, removed: false }).exec();
  const taskByLineId = new Map<string, any>();
  for (const t of existingTasks) {
    if (t.piLineId) taskByLineId.set(String(t.piLineId), t);
  }

  const clientId = resolveRef(piDoc.client);
  const clientName =
    typeof piDoc.client === 'object' && piDoc.client ? piDoc.client.name || '' : '';
  const salesOwnerId = resolveRef(piDoc.createdBy);
  const currentLineIds = new Set<string>();

  let index = existingTasks.length;
  for (const item of piDoc.items || []) {
    const lineId = String(item.lineId || uniqueId());
    currentLineIds.add(lineId);
    const existing = taskByLineId.get(lineId);

    const displayTitle = item.model ? `[${item.model}] ${item.itemName}` : item.itemName;
    const supplierNote = item.supplierModel
      ? `${item.supplierName || ''} (供方型号: ${item.supplierModel})`
      : item.supplierName || '';

    if (!existing) {
      index += 1;
      await new FulfillmentTask({
        taskNo: `FT-${piDoc.year}-${String(piDoc.number).padStart(4, '0')}-${String(index).padStart(2, '0')}`,
        pi: piDoc._id,
        piNumber: piDoc.number,
        piVersion: piDoc.version || 1,
        piLineId: lineId,
        client: clientId,
        clientName,
        salesOwner: salesOwnerId,
        createdBy: salesOwnerId,
        product: resolveRef(item.product),
        itemName: displayTitle,
        description: item.specification || item.description || '',
        supplyType: item.supplyType || 'self_produced',
        supplierName: supplierNote.trim(),
        purchasePriceCny: Number(item.purchasePriceRmb || 0),
        quantity: item.quantity,
        unitPriceUsd: item.price,
        expectedReadyDate: piDoc.expiredDate,
        status: 'pending',
        priority: piDoc.priority || 'normal',
        changeAlert: isRevision ? 'added' : 'none',
        changeDetail: isRevision ? `PI V${piDoc.version} 新增产品，数量 ${item.quantity}` : '',
      }).save();
    } else if (isRevision) {
      const qtyChanged = Number(existing.quantity) !== Number(item.quantity);
      const nameChanged = existing.itemName !== displayTitle;
      if (qtyChanged || nameChanged) {
        const oldQty = existing.quantity;
        existing.quantity = item.quantity;
        existing.itemName = displayTitle;
        existing.description = item.specification || item.description || '';
        existing.supplyType = item.supplyType || existing.supplyType;
        if (supplierNote.trim()) existing.supplierName = supplierNote.trim();
        if (item.purchasePriceRmb) existing.purchasePriceCny = Number(item.purchasePriceRmb);
        existing.unitPriceUsd = item.price;
        existing.piVersion = piDoc.version || 1;
        existing.priority = piDoc.priority || existing.priority || 'normal';
        existing.changeAlert = 'qty_changed';
        existing.changeDetail = `PI V${piDoc.version} 变更：数量 ${oldQty} → ${item.quantity}`;
        existing.updated = new Date();
        await existing.save();
      }
    }
  }

  if (isRevision) {
    for (const task of existingTasks) {
      if (
        task.piLineId &&
        !currentLineIds.has(String(task.piLineId)) &&
        task.status !== 'cancelled'
      ) {
        task.changeAlert = 'removed';
        task.changeDetail = `PI V${piDoc.version} 已移除此产品，请核实工厂/供应商后确认取消`;
        task.piVersion = piDoc.version || 1;
        task.updated = new Date();
        await task.save();
      }
    }
  }
};

function modelController() {
  const Model = mongoose.model('SalesOrder');
  const methods = createCRUDController('SalesOrder');

  methods.create = async (req: Request, res: Response) => {
    const body = req.body || {};
    if (!body.client) {
      return res.status(400).json({ success: false, result: null, message: '请选择客户' });
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: '请至少选择一款产品' });
    }

    const exchangeRate = Number(body.exchangeRate || 7.2) || 7.2;
    const markupFactor = Number(body.markupFactor || 1.1) || 1.1;
    const { processedItems, subTotal, totalCbm, totalGw } = await processItems(
      body.items,
      exchangeRate,
      markupFactor
    );

    const taxRate = Number(body.taxRate || 0);
    const discount = Number(body.discount || 0);
    const taxTotal = Number(calculate.multiply(subTotal, taxRate / 100));
    const total = Math.max(0, Number(calculate.sub(calculate.add(subTotal, taxTotal), discount)));
    const depositPercent = Number(body.depositPercent ?? 30);
    const depositAmount = Number(((total * depositPercent) / 100).toFixed(2));

    let nextNumber = body.number;
    if (!nextNumber) {
      const lastDoc = await Model.findOne({ removed: false }).sort({ number: -1 }).select('number').exec();
      nextNumber = (lastDoc?.number || 0) + 1;
    }

    const admin = (req as AuthenticatedRequest).admin as any;
    const now = new Date();
    const validDays = Number(body.validDays || 15);
    const piDate = body.date ? new Date(body.date) : now;
    const expiredDate = body.expiredDate
      ? new Date(body.expiredDate)
      : new Date(piDate.getTime() + validDays * 24 * 3600 * 1000);
    const currency = body.currency || 'USD';
    const profile = await getTradeProfile();
    const selectedBank = resolveBankAccount(profile, body.bankAccountId, currency);

    const doc = await new Model({
      client: resolveRef(body.client),
      sourceQuote: resolveRef(body.sourceQuote) || undefined,
      number: nextNumber,
      year: body.year || now.getFullYear(),
      piCode:
        body.piCode ||
        `RKPI${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(nextNumber).padStart(2, '0')}`,
      version: 1,
      date: piDate,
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
      depositPercent,
      depositAmount,
      status: 'draft',
      notes: body.notes || '',
      createdBy: admin?._id,
    }).save();

    await logActivity(req, {
      module: 'pi',
      action: '新建形式发票 (PI)',
      targetId: String(doc._id),
      piId: String(doc._id),
      targetLabel: doc.piCode || `PI-${doc.year}-${doc.number}`,
      detail: `共 ${processedItems.length} 款产品，总额 $${total.toFixed(2)}`,
    });

    return res.status(200).json({
      success: true,
      result: doc,
      message: '形式发票 (PI) 创建成功',
    });
  };

  methods.update = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const existing: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();

    if (!existing) {
      return res.status(404).json({ success: false, result: null, message: '未找到该形式发票 (PI)' });
    }

    if (['invoiced', 'shipped', 'delivered'].includes(existing.status)) {
      return res.status(400).json({
        success: false,
        result: null,
        message: '该 PI 已生成正式发票或已发货，无法直接修改',
      });
    }

    const body = req.body || {};
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: '请至少保留一款产品' });
    }

    const exchangeRate = Number(body.exchangeRate || existing.exchangeRate || 7.2) || 7.2;
    const markupFactor = Number(body.markupFactor || existing.markupFactor || 1.1) || 1.1;
    const { processedItems, subTotal, totalCbm, totalGw } = await processItems(
      body.items,
      exchangeRate,
      markupFactor
    );

    const taxRate = Number(body.taxRate ?? existing.taxRate ?? 0);
    const discount = Number(body.discount ?? existing.discount ?? 0);
    const taxTotal = Number(calculate.multiply(subTotal, taxRate / 100));
    const total = Math.max(0, Number(calculate.sub(calculate.add(subTotal, taxTotal), discount)));
    const depositPercent = Number(body.depositPercent ?? existing.depositPercent ?? 30);
    const depositAmount = Number(((total * depositPercent) / 100).toFixed(2));

    const alreadyConfirmed = PI_CONFIRMED_STATUSES.includes(existing.status);
    const nextVersion = alreadyConfirmed ? (existing.version || 1) + 1 : existing.version || 1;
    const nextCurrency = body.currency || existing.currency || 'USD';
    let bankAccountId = existing.bankAccountId || '';
    let bankAccountSnapshot = existing.bankAccountSnapshot;
    if (body.bankAccountId !== undefined) {
      const profile = await getTradeProfile();
      const resolved = resolveBankAccount(profile, body.bankAccountId, nextCurrency);
      bankAccountId = resolved?.id || body.bankAccountId || '';
      bankAccountSnapshot = resolved || undefined;
    }

    const updated = await Model.findOneAndUpdate(
      { _id: existing._id },
      {
        $set: {
          client: resolveRef(body.client) || resolveRef(existing.client),
          piCode: body.piCode ?? existing.piCode,
          date: body.date ? new Date(body.date) : existing.date,
          expiredDate: body.expiredDate ? new Date(body.expiredDate) : existing.expiredDate,
          validDays: Number(body.validDays ?? existing.validDays ?? 15),
          tradeTerm: body.tradeTerm ?? existing.tradeTerm,
          exchangeRate,
          markupFactor,
          fromName: body.fromName ?? existing.fromName,
          fromPhone: body.fromPhone ?? existing.fromPhone,
          fromEmail: body.fromEmail ?? existing.fromEmail,
          clientCode: body.clientCode ?? existing.clientCode,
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
          depositPercent,
          depositAmount,
          version: nextVersion,
          notes: body.notes ?? existing.notes,
          revisionNotes: body.revisionNotes ?? existing.revisionNotes,
          updated: new Date(),
        },
      },
      { new: true }
    ).exec();

    if (alreadyConfirmed && updated) {
      await syncFulfillmentTasksForPI(updated, true);
    }

    await logActivity(req, {
      module: 'pi',
      action: alreadyConfirmed ? `PI 升版改单 (V${nextVersion})` : '修改 PI 草稿',
      targetId: String(existing._id),
      piId: String(existing._id),
      targetLabel: `${existing.piCode || `PI-${existing.year}-${existing.number}`} V${nextVersion}`,
      detail: `产品数 ${processedItems.length} 款，总额 $${Number(existing.total || 0).toFixed(2)} → $${total.toFixed(2)}`,
    });

    return res.status(200).json({
      success: true,
      result: updated,
      message: alreadyConfirmed
        ? `PI 已升版至 V${nextVersion}，并同步变更提醒至跟单端`
        : 'PI 草稿已更新（客户确认前不会推送给跟单端）',
    });
  };

  methods.confirm = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();

    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    if (!pi.items || pi.items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: 'PI 产品明细为空，无法推单' });
    }
    if (PI_CONFIRMED_STATUSES.includes(pi.status)) {
      return res.status(400).json({ success: false, result: null, message: '该 PI 已经推送至跟单端了' });
    }
    const depositPercent = Number(pi.depositPercent ?? 30);
    if (depositPercent > 0 && !pi.depositConfirmed) {
      return res.status(400).json({
        success: false,
        result: null,
        message: '需先确认收到客户定金后才会推单至跟单端（请点击【确认定金并推跟单】；若免定金请先将定金比例设为 0%）',
      });
    }

    pi.status = 'confirmed';
    pi.customerConfirmedAt = new Date();
    pi.updated = new Date();
    await pi.save();

    await syncFulfillmentTasksForPI(pi, false);

    await logActivity(req, {
      module: 'pi',
      action: '免定金确认 PI 并推跟单',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: pi.piCode || `PI-${pi.year}-${pi.number}`,
      detail: `已拆分为 ${(pi.items || []).length} 条跟单任务推送至跟单工作台`,
    });

    return res.status(200).json({
      success: true,
      result: pi,
      message: '已确认 PI 并自动推送至跟单工作台！',
    });
  };

  methods.confirmDeposit = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    if (!pi.items || pi.items.length === 0) {
      return res.status(400).json({ success: false, result: null, message: 'PI 产品明细为空，无法确认定金并推单' });
    }

    const { amount, remark = '' } = req.body || {};
    const wasUnpushed = !PI_CONFIRMED_STATUSES.includes(pi.status);
    pi.depositConfirmed = true;
    pi.depositPaidAmount = Number(amount ?? pi.depositAmount ?? 0);
    pi.depositPaidAt = new Date();
    pi.depositRemark = String(remark || '微信工作通知确认已收定金');
    if (wasUnpushed) {
      pi.status = 'confirmed';
      pi.customerConfirmedAt = new Date();
    }
    pi.updated = new Date();
    await pi.save();

    if (wasUnpushed) {
      await syncFulfillmentTasksForPI(pi, false);
    }

    await logActivity(req, {
      module: 'pi',
      action: wasUnpushed ? '确认收到定金并推跟单' : '微信确认已收定金',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: pi.piCode || `PI-${pi.year}-${pi.number}`,
      detail: wasUnpushed
        ? `定金实收 ${pi.depositPaidAmount} ${pi.currency || 'USD'}；${pi.depositRemark}；已自动拆分 ${(pi.items || []).length} 条跟单任务推送至跟单工作台`
        : `定金实收 ${pi.depositPaidAmount} ${pi.currency || 'USD'}；${pi.depositRemark}`,
    });

    return res.status(200).json({
      success: true,
      result: pi,
      message: wasUnpushed
        ? '定金已确认到账！订单已自动拆分推送至跟单工作台！'
        : '定金已确认留痕',
    });
  };

  methods.confirmBalance = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    if (!PI_CONFIRMED_STATUSES.includes(pi.status)) {
      return res.status(400).json({
        success: false,
        result: null,
        message: '请先由客户确认 PI 并推进跟单后，再确认尾款',
      });
    }

    const { amount, remark = '' } = req.body || {};
    const defaultBalance = Math.max(0, Number(pi.total || 0) - Number(pi.depositPaidAmount || 0));
    pi.balanceConfirmed = true;
    pi.balancePaidAmount = Number(amount ?? defaultBalance);
    pi.balancePaidAt = new Date();
    pi.balanceRemark = String(remark || '微信工作通知确认已收尾款');
    if (!['invoiced', 'shipped', 'delivered'].includes(pi.status)) {
      pi.status = 'balance_paid';
    }
    pi.updated = new Date();
    await pi.save();

    await logActivity(req, {
      module: 'pi',
      action: '微信确认已收尾款',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: pi.piCode || `PI-${pi.year}-${pi.number}`,
      detail: `尾款实收 $${pi.balancePaidAmount}；${pi.balanceRemark}`,
    });

    return res.status(200).json({
      success: true,
      result: pi,
      message: '尾款已确认！现在可以一键生成正式发票 (Invoice)',
    });
  };

  methods.convert = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();

    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    if (pi.convertedInvoice) {
      return res.status(400).json({ success: false, result: null, message: '该 PI 已经生成过正式发票' });
    }
    if (!pi.balanceConfirmed) {
      return res.status(400).json({
        success: false,
        result: null,
        message: '尾款尚未确认，请先根据微信打款通知点击【确认尾款】后再生成正式发票 (Invoice)',
      });
    }

    const lastInvoice = await InvoiceModel.findOne({ removed: false })
      .sort({ number: -1 })
      .select('number')
      .exec();
    const nextInvoiceNumber = (lastInvoice?.number || 0) + 1;

    const invoiceData = {
      createdBy: resolveRef(pi.createdBy) || (req as AuthenticatedRequest).admin?._id,
      number: nextInvoiceNumber,
      year: new Date().getFullYear(),
      date: new Date(),
      expiredDate: pi.expiredDate || new Date(),
      client: resolveRef(pi.client),
      items: (pi.items || []).map((item: any) => {
        const mapped: Record<string, unknown> = {
          itemName: item.model ? `[${item.model}] ${item.itemName}` : item.itemName,
          description: item.specification || item.description || '',
          quantity: item.quantity,
          price: item.price,
          total: item.total,
        };
        const prodId = resolveRef(item.product);
        if (prodId) mapped.product = prodId;
        if (item.productSnapshot && typeof item.productSnapshot === 'object') {
          mapped.productSnapshot = {
            name: item.productSnapshot.name,
            price: item.productSnapshot.price,
          };
        }
        return mapped;
      }),
      taxRate: pi.taxRate || 0,
      subTotal: pi.subTotal || 0,
      taxTotal: pi.taxTotal || 0,
      total: pi.total || 0,
      currency: pi.currency || 'USD',
      discount: pi.discount || 0,
      credit: pi.total || 0,
      paymentStatus: 'paid',
      status: 'sent',
      notes: `关联 ${pi.piCode || `PI-${pi.year}-${pi.number}`} (V${pi.version || 1}) | Total CBM: ${pi.totalCbm || 0} m³ | Total G.W: ${pi.totalGw || 0} KG`,
    };

    const invoice = await new InvoiceModel(invoiceData).save();
    await InvoiceModel.findOneAndUpdate(
      { _id: invoice._id },
      { pdf: 'invoice-' + invoice._id + '.pdf' }
    ).exec();
    increaseBySettingKey({ settingKey: 'last_invoice_number' });

    pi.status = 'invoiced';
    pi.convertedInvoice = invoice._id;
    pi.updated = new Date();
    await pi.save();

    await logActivity(req, {
      module: 'invoice',
      action: '生成正式商业发票 (Invoice)',
      targetId: String(invoice._id),
      piId: String(pi._id),
      targetLabel: `INV-${invoice.year}-${String(invoice.number).padStart(4, '0')}`,
      detail: `由 ${pi.piCode || `PI-${pi.year}-${pi.number}`} 生成，金额 $${Number(invoice.total || 0).toFixed(2)}`,
    });

    return res.status(200).json({
      success: true,
      result: invoice,
      message: '正式发票 (Commercial Invoice) 生成成功！',
    });
  };

  methods.exportExcel = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    const includeInternal = req.query.internal === '1';
    const amountMode = req.query.amountMode === 'deposit' ? 'deposit' : 'full';
    const wb = await buildTradeDocumentWorkbook(pi, 'PROFORMA INVOICE', includeInternal, { amountMode });
    const modeSuffix = amountMode === 'deposit' ? '_DEPOSIT' : '';
    const fileName = `${pi.piCode || `PI-${pi.year}-${pi.number}`}_V${pi.version || 1}${modeSuffix}${includeInternal ? '_INTERNAL' : ''}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    await wb.xlsx.write(res);
    res.end();
  };

  methods.exportPdf = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    const amountMode = req.query.amountMode === 'deposit' ? 'deposit' : 'full';
    const buffer = await generateTradePdfBuffer(pi, 'PROFORMA INVOICE', { amountMode });
    const modeSuffix = amountMode === 'deposit' ? '_DEPOSIT' : '';
    const fileName = `${pi.piCode || `PI-${pi.year}-${pi.number}`}_V${pi.version || 1}${modeSuffix}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.send(buffer);
  };

  methods.exportPackingListPdf = async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, result: null, message: '无效的 PI ID' });
    }
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    const buffer = await generatePackingListPdfBuffer(pi);
    await logActivity(req, {
      module: 'pi',
      action: '导出箱单 (Packing List PDF)',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: pi.piCode || `PI-${pi.year}-${pi.number}`,
      detail: `共 ${(pi.items || []).length} 款产品，总体积 ${Number(pi.totalCbm || 0).toFixed(2)} m³`,
    });
    const baseCode = (pi.piCode || `PI-${pi.year}-${pi.number}`).replace(/^PI/i, 'PL').replace(/^RKPI/i, 'RKPL');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(`${baseCode}_PackingList.pdf`)}"`
    );
    res.send(buffer);
  };

  methods.markShipped = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }
    const { trackingNo = '', carrier = '', remark = '' } = req.body || {};
    pi.shippingTrackingNo = String(trackingNo || '');
    pi.shippingCarrier = String(carrier || '');
    pi.shippedAt = new Date();
    pi.status = 'shipped';
    if (remark) {
      pi.notes = pi.notes ? `${pi.notes} | 发货: ${remark}` : `发货: ${remark}`;
    }
    pi.updated = new Date();
    await pi.save();

    await logActivity(req, {
      module: 'pi',
      action: '登记发货并订单完结',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: pi.piCode || `PI-${pi.year}-${pi.number}`,
      detail: `物流:${carrier || '-'}，提单号:${trackingNo}`,
    });

    return res.status(200).json({
      success: true,
      result: pi,
      message: '已登记发货单号，订单正式完结！',
    });
  };

  methods.getProgress = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const pi: any = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI' });
    }

    const FulfillmentTask = mongoose.model('FulfillmentTask');
    const ActivityLog = mongoose.model('ActivityLog');
    const tasks = await FulfillmentTask.find({ pi: pi._id, removed: false })
      .sort({ created: 1 })
      .exec();

    let invoice = null;
    if (pi.convertedInvoice) {
      invoice = await InvoiceModel.findOne({ _id: pi.convertedInvoice, removed: false }).exec();
      // Auto-heal dangling convertedInvoice if invoice was deleted earlier
      if (!invoice) {
        const fallbackStatus = pi.balanceConfirmed
          ? 'balance_paid'
          : pi.productionReady
          ? 'ready_to_ship'
          : 'confirmed';
        pi.convertedInvoice = undefined;
        if (pi.status === 'invoiced') pi.status = fallbackStatus;
        await Model.findByIdAndUpdate(pi._id, {
          $unset: { convertedInvoice: '' },
          $set: { status: pi.status, updated: new Date() },
        }).exec();
      }
    }

    const logs = await ActivityLog.find({
      removed: false,
      $or: [{ piId: String(pi._id) }, { targetId: String(pi._id) }],
    })
      .sort({ created: -1 })
      .limit(50)
      .exec();

    return res.status(200).json({
      success: true,
      result: { pi, tasks, invoice, logs },
      message: 'PI 进度详情加载成功',
    });
  };

  methods.listWithProgress = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const andClauses: any[] = [{ removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);
    const clientId = String(req.query.clientId || '').trim();
    if (clientId && mongoose.isValidObjectId(clientId)) {
      andClauses.push({ client: clientId });
    }
    const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const pis: any[] = await Model.find(query).sort({ created: -1 }).limit(100).exec();
    const piIds = pis.map((p) => p._id);

    // Check which referenced invoices still exist (prevent 404 dangling links)
    const invIds = pis.map((p) => p.convertedInvoice).filter(Boolean);
    const activeInvoices = invIds.length
      ? await InvoiceModel.find({ _id: { $in: invIds }, removed: false }).select('_id').exec()
      : [];
    const activeInvSet = new Set(activeInvoices.map((i: any) => String(i._id)));

    const FulfillmentTask = mongoose.model('FulfillmentTask');
    const allTasks = await FulfillmentTask.find({
      pi: { $in: piIds },
      removed: false,
      status: { $ne: 'cancelled' },
    }).exec();

    const taskStatsByPi = new Map<
      string,
      { total: number; ready: number; inProgress: number; pending: number; alerts: number; earliestDue: Date | null }
    >();

    for (const t of allTasks) {
      const pid = String(typeof t.pi === 'object' && t.pi ? t.pi._id : t.pi);
      const st = taskStatsByPi.get(pid) || {
        total: 0,
        ready: 0,
        inProgress: 0,
        pending: 0,
        alerts: 0,
        earliestDue: null,
      };
      st.total += 1;
      if (t.status === 'ready') st.ready += 1;
      else if (t.status === 'in_progress') st.inProgress += 1;
      else st.pending += 1;
      if (t.changeAlert && t.changeAlert !== 'none') st.alerts += 1;
      if (t.expectedReadyDate) {
        const d = new Date(t.expectedReadyDate);
        if (!st.earliestDue || d < st.earliestDue) st.earliestDue = d;
      }
      taskStatsByPi.set(pid, st);
    }

    const enriched = [];
    for (const p of pis) {
      const obj = p.toObject();
      if (obj.convertedInvoice && !activeInvSet.has(String(obj.convertedInvoice))) {
        const fallbackStatus = obj.balanceConfirmed
          ? 'balance_paid'
          : obj.productionReady
          ? 'ready_to_ship'
          : 'confirmed';
        obj.convertedInvoice = undefined;
        if (obj.status === 'invoiced') obj.status = fallbackStatus;
        await Model.findByIdAndUpdate(p._id, {
          $unset: { convertedInvoice: '' },
          $set: { status: obj.status, updated: new Date() },
        }).exec();
      }
      obj.taskProgress = taskStatsByPi.get(String(p._id)) || {
        total: 0,
        ready: 0,
        inProgress: 0,
        pending: 0,
        alerts: 0,
        earliestDue: null,
      };
      enriched.push(obj);
    }

    return res.status(200).json({
      success: true,
      result: enriched,
      message: 'PI 列表加载成功',
    });
  };

  methods.addFollowUp = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('SalesOrder', req);
    const { content, nextFollowDate } = req.body || {};
    if (!content || !String(content).trim()) {
      return res.status(400).json({ success: false, result: null, message: '请填写跟进内容' });
    }
    const admin = (req as AuthenticatedRequest).admin as any;
    const logEntry = {
      content: String(content).trim(),
      nextFollowDate: nextFollowDate ? new Date(nextFollowDate) : undefined,
      createdByName: admin?.name || '业务员',
      createdBy: admin?._id,
      createdAt: new Date(),
    };

    const andClauses: any[] = [{ _id: req.params.id, removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);
    const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const result = await Model.findOneAndUpdate(
      query,
      {
        $push: { followUpLogs: { $each: [logEntry], $position: 0 } },
        $set: { updated: new Date() },
      },
      { new: true }
    ).exec();

    if (!result) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI 或无权限操作' });
    }

    await logActivity(req, {
      module: 'pi',
      action: '记录 PI 跟进进度',
      targetId: String(result._id),
      piId: String(result._id),
      targetLabel: result.piCode || `PI-${result.year}-${result.number}`,
      detail: String(content).trim().slice(0, 120),
    });

    return res.status(200).json({
      success: true,
      result,
      message: 'PI 跟进记录已保存',
    });
  };

  methods.updatePriority = async (req: Request, res: Response) => {
    const admin = (req as AuthenticatedRequest).admin as any;
    if (admin?.role !== 'owner') {
      return res.status(403).json({
        success: false,
        result: null,
        message: '仅外贸经理有权调整 PI 订单优先级',
      });
    }

    const { priority } = req.body || {};
    if (!['urgent', 'high', 'normal', 'low'].includes(String(priority))) {
      return res.status(400).json({
        success: false,
        result: null,
        message: '无效的优先级（仅支持 urgent / high / normal / low）',
      });
    }

    const pi: any = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      { $set: { priority, updated: new Date() } },
      { new: true }
    ).exec();

    if (!pi) {
      return res.status(404).json({ success: false, result: null, message: '未找到该 PI 订单' });
    }

    const FulfillmentTask = mongoose.model('FulfillmentTask');
    await FulfillmentTask.updateMany(
      { pi: pi._id, removed: false, status: { $ne: 'cancelled' } },
      { $set: { priority, updated: new Date() } }
    ).exec();

    const PRIORITY_CN: Record<string, string> = {
      urgent: '紧急',
      high: '高优',
      normal: '普通',
      low: '低',
    };
    const piCode = pi.piCode || `PI-${pi.year}-${String(pi.number).padStart(4, '0')}`;
    const clientName = typeof pi.client === 'object' && pi.client ? pi.client.name || '' : '';
    const salesOwnerId = resolveRef(pi.createdBy);

    await logActivity(req, {
      module: 'pi',
      action: '外贸经理调整 PI 优先级',
      targetId: String(pi._id),
      piId: String(pi._id),
      targetLabel: piCode,
      detail: `${clientName ? `客户：${clientName} · ` : ''}优先级调整为「${PRIORITY_CN[String(priority)]}」（已同步至跟单工作台）`,
      notify: {
        title: `订单优先级变更：${piCode} → ${PRIORITY_CN[String(priority)]}`,
        level: priority === 'urgent' ? 'error' : priority === 'high' ? 'warning' : 'info',
        link: '/fulfillment',
        targetRoles: ['owner', 'merchandiser', 'sales'],
        targetUserIds: salesOwnerId ? [String(salesOwnerId)] : [],
      },
    });

    return res.status(200).json({
      success: true,
      result: pi,
      message: `PI 优先级已更新为「${PRIORITY_CN[String(priority)]}」并同步至跟单端`,
    });
  };

  methods.mail = async (_req: Request, res: Response) => {
    return res.status(200).json({
      success: false,
      result: null,
      message: '请导出客户版 Excel/PDF 后发送给客户',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
