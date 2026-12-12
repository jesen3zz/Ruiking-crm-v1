const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
const {
  buildFulfillmentSummaryWorkbook,
  generateWorkOrderPdfBuffer,
} = require('@/services/fulfillmentExport');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';

function modelController() {
  const Model = mongoose.model('FulfillmentTask');
  const SalesOrderModel = mongoose.model('SalesOrder');
  const methods = createCRUDController('FulfillmentTask');

  const syncPiProductionStatus = async (piId: any) => {
    if (!piId) return;
    const tasks = await Model.find({
      pi: piId,
      removed: false,
      status: { $ne: 'cancelled' },
    }).exec();
    if (tasks.length === 0) return;

    const pi = await SalesOrderModel.findOne({ _id: piId, removed: false }).exec();
    if (!pi) return;

    const allReady = tasks.every((t: any) => t.status === 'ready');
    const anyInProgress = tasks.some((t: any) => t.status === 'in_progress' || t.status === 'ready');

    if (allReady) {
      pi.productionReady = true;
      if (!['balance_paid', 'invoiced', 'shipped', 'delivered'].includes(pi.status)) {
        pi.status = 'ready_to_ship';
      }
      pi.updated = new Date();
      await pi.save();
    } else if (anyInProgress) {
      pi.productionReady = false;
      if (pi.status === 'confirmed' || pi.status === 'ready_to_ship') {
        pi.status = 'in_production';
      }
      pi.updated = new Date();
      await pi.save();
    }
  };

  methods.update = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('FulfillmentTask', req);
    const existing = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();

    if (!existing) {
      return res.status(404).json({ success: false, result: null, message: '未找到该跟单任务' });
    }

    const admin = (req as any).admin;
    const isOwner = admin?.role === 'owner';

    const {
      supplyType,
      supplierName,
      purchasePriceCny,
      expectedReadyDate,
      status,
      priority,
      notes,
    } = req.body || {};

    const currentPriority = existing.priority || 'normal';
    const isChangingPriority =
      priority !== undefined &&
      ['urgent', 'high', 'normal', 'low'].includes(String(priority)) &&
      String(priority) !== currentPriority;

    if (isChangingPriority && !isOwner) {
      return res.status(403).json({
        success: false,
        result: null,
        message: '仅外贸经理有权调整订单优先级，跟单端不可修改优先级',
      });
    }

    const updates: Record<string, unknown> = { updated: new Date() };
    if (supplyType !== undefined) updates.supplyType = supplyType;
    if (supplierName !== undefined) updates.supplierName = supplierName;
    if (purchasePriceCny !== undefined) updates.purchasePriceCny = Number(purchasePriceCny || 0);
    if (expectedReadyDate !== undefined) updates.expectedReadyDate = expectedReadyDate;
    if (isOwner && isChangingPriority) {
      updates.priority = priority;
    }
    if (notes !== undefined) updates.notes = notes;
    if (status !== undefined) {
      updates.status = status;
      if (status === 'ready') {
        updates.actualReadyDate = new Date();
      }
    }

    const updated = await Model.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true }
    ).exec();

    const piId = typeof existing.pi === 'object' && existing.pi ? existing.pi._id : existing.pi;
    // Keep parent PI and sibling fulfillment tasks synced when owner updates priority
    if (isOwner && isChangingPriority && piId) {
      await Promise.all([
        SalesOrderModel.findOneAndUpdate(
          { _id: piId, removed: false },
          { $set: { priority, updated: new Date() } }
        ).exec(),
        Model.updateMany(
          { pi: piId, removed: false, status: { $ne: 'cancelled' } },
          { $set: { priority, updated: new Date() } }
        ).exec(),
      ]);
    }
    await syncPiProductionStatus(piId);

    const STATUS_CN: Record<string, string> = {
      pending: '待排产/待采购',
      in_progress: '生产/采购中',
      ready: '生产/备货完成',
      cancelled: '已取消',
    };

    const PRIORITY_CN: Record<string, string> = {
      urgent: '紧急',
      high: '高优',
      normal: '普通',
      low: '低',
    };

    await logActivity(req, {
      module: 'fulfillment',
      action: status === 'ready' ? '标记生产/备货完成' : priority && !status ? '调整跟单优先级' : '更新跟单进度',
      targetId: String(existing._id),
      piId: piId ? String(piId) : '',
      targetLabel: `${existing.taskNo} (${existing.itemName})`,
      detail: [
        status ? `状态→${STATUS_CN[String(status)] || status}` : '',
        priority ? `优先级→${PRIORITY_CN[String(priority)] || priority}` : '',
        supplierName ? `供应商:${supplierName}` : '',
        purchasePriceCny ? `采购价:¥${purchasePriceCny}` : '',
        notes ? `备注:${notes}` : '',
      ]
        .filter(Boolean)
        .join('；'),
    });

    return res.status(200).json({
      success: true,
      result: updated,
      message: '跟单进度已更新并同步至业务端',
    });
  };

  methods.ackChange = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('FulfillmentTask', req);
    const existing = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();

    if (!existing) {
      return res.status(404).json({ success: false, result: null, message: '未找到该跟单任务' });
    }

    const updates: Record<string, unknown> = {
      changeAlert: 'none',
      changeDetail: '',
      updated: new Date(),
    };
    if (existing.changeAlert === 'removed') {
      updates.status = 'cancelled';
    }

    const updated = await Model.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true }
    ).exec();

    const piId = typeof existing.pi === 'object' && existing.pi ? existing.pi._id : existing.pi;
    await syncPiProductionStatus(piId);

    await logActivity(req, {
      module: 'fulfillment',
      action: '跟单确认知悉 PI 变更',
      targetId: String(existing._id),
      piId: piId ? String(piId) : '',
      targetLabel: `${existing.taskNo} (${existing.itemName})`,
      detail: existing.changeDetail || '已确认 PI 变更内容',
    });

    return res.status(200).json({
      success: true,
      result: updated,
      message: '已确认 PI 变更',
    });
  };

  methods.exportExcel = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('FulfillmentTask', req);
    const andClauses: any[] = [{ removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);
    if (req.query.supplyType && ['self_produced', 'outsourced'].includes(String(req.query.supplyType))) {
      andClauses.push({ supplyType: String(req.query.supplyType) });
    }
    const tasks = await Model.find(andClauses.length === 1 ? andClauses[0] : { $and: andClauses })
      .sort({ created: -1 })
      .exec();

    const wb = await buildFulfillmentSummaryWorkbook(tasks);
    const suffix =
      req.query.supplyType === 'self_produced'
        ? '_自产生产单'
        : req.query.supplyType === 'outsourced'
        ? '_外购采购单'
        : '_跟单总表';
    const fileName = `Fulfillment${suffix}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    await wb.xlsx.write(res);
    res.end();
  };

  methods.exportWorkOrderPdf = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('FulfillmentTask', req);
    const task = await Model.findOne({
      $and: [{ _id: req.params.id, removed: false }, scopeFilter],
    }).exec();
    if (!task) {
      return res.status(404).json({ success: false, result: null, message: '未找到该跟单任务' });
    }
    const buffer = await generateWorkOrderPdfBuffer(task);
    const fileName = `${task.taskNo}_${task.supplyType === 'outsourced' ? '采购单' : '生产单'}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.send(buffer);
  };

  return methods;
}

module.exports = modelController();

export {};
