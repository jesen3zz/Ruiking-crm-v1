const mongoose = require('mongoose');
const moment = require('moment');
const { buildScopeFilter, PI_CONFIRMED_STATUSES } = require('@/middlewares/rbacScope');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const withScope = (modelName: string, req: Request, extra: Record<string, unknown> = {}) => {
  const andClauses: Record<string, unknown>[] = [{ removed: false }];
  const scope = buildScopeFilter(modelName, req);
  if (scope && Object.keys(scope).length > 0) andClauses.push(scope);
  if (Object.keys(extra).length > 0) andClauses.push(extra);
  return andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
};

export async function getTradeStats(req: Request, res: Response) {
  const Client = mongoose.model('Client');
  const Lead = mongoose.model('Lead');
  const Quote = mongoose.model('Quote');
  const SalesOrder = mongoose.model('SalesOrder');
  const Invoice = mongoose.model('Invoice');
  const FulfillmentTask = mongoose.model('FulfillmentTask');

  const role = ((req as AuthenticatedRequest).admin as any)?.role || 'owner';

  const [clients, leads, quotes, pis, invoices, tasks] = await Promise.all([
    Client.find(withScope('Client', req)).exec(),
    Lead.find(withScope('Lead', req)).exec(),
    Quote.find(withScope('Quote', req)).exec(),
    SalesOrder.find(withScope('SalesOrder', req)).exec(),
    Invoice.find(withScope('Invoice', req)).exec(),
    FulfillmentTask.find(withScope('FulfillmentTask', req)).exec(),
  ]);

  const confirmedPis = pis.filter((p: any) => PI_CONFIRMED_STATUSES.includes(p.status));
  const shippedPis = pis.filter((p: any) => ['invoiced', 'shipped', 'delivered'].includes(p.status));

  let totalPiUsd = 0;
  let totalDepositCollectedUsd = 0;
  let totalBalanceCollectedUsd = 0;
  let totalEstimatedCostUsd = 0;

  for (const pi of confirmedPis) {
    const rate = Number(pi.exchangeRate || 7.2) || 7.2;
    totalPiUsd += Number(pi.total || 0);
    if (pi.depositConfirmed) totalDepositCollectedUsd += Number(pi.depositPaidAmount || 0);
    if (pi.balanceConfirmed) totalBalanceCollectedUsd += Number(pi.balancePaidAmount || 0);

    for (const it of pi.items || []) {
      const rmb = Number(it.purchasePriceRmb || 0) * Number(it.quantity || 0);
      if (rmb > 0) {
        totalEstimatedCostUsd += rmb / rate;
      }
    }
  }

  const totalInvoiceUsd = invoices.reduce((s: number, inv: any) => s + Number(inv.total || 0), 0);
  const estimatedProfitUsd =
    totalEstimatedCostUsd > 0 ? Number((totalPiUsd - totalEstimatedCostUsd).toFixed(2)) : 0;
  const estimatedMarginPercent =
    totalPiUsd > 0 && totalEstimatedCostUsd > 0
      ? Number(((estimatedProfitUsd / totalPiUsd) * 100).toFixed(1))
      : 0;

  // 1. Sales Funnel
  const funnel = [
    { stage: '线索 (Leads)', count: leads.length },
    { stage: '报价单 (Quotes)', count: quotes.length },
    { stage: '形式发票 (PI)', count: pis.length },
    { stage: '客户确认 PI', count: confirmedPis.length },
    { stage: '开票/发货完结', count: shippedPis.length },
  ];

  // 2. Monthly USD Trend (last 6 months)
  const monthlyMap = new Map<string, { month: string; piUsd: number; invoiceUsd: number; orders: number }>();
  for (let i = 5; i >= 0; i--) {
    const key = moment().subtract(i, 'months').format('YYYY-MM');
    monthlyMap.set(key, { month: key, piUsd: 0, invoiceUsd: 0, orders: 0 });
  }
  for (const pi of confirmedPis) {
    const k = moment(pi.date || pi.created).format('YYYY-MM');
    const bucket = monthlyMap.get(k);
    if (bucket) {
      bucket.piUsd = Number((bucket.piUsd + Number(pi.total || 0)).toFixed(2));
      bucket.orders += 1;
    }
  }
  for (const inv of invoices) {
    const k = moment(inv.date || inv.created).format('YYYY-MM');
    const bucket = monthlyMap.get(k);
    if (bucket) {
      bucket.invoiceUsd = Number((bucket.invoiceUsd + Number(inv.total || 0)).toFixed(2));
    }
  }

  // 3. Top Customers (by confirmed PI USD)
  const customerMap = new Map<string, { name: string; country: string; orders: number; totalUsd: number }>();
  for (const pi of confirmedPis) {
    const cName = pi.client?.name || '未知客户';
    const cKey = String(pi.client?._id || cName);
    const prev = customerMap.get(cKey) || {
      name: cName,
      country: pi.client?.country || '-',
      orders: 0,
      totalUsd: 0,
    };
    prev.orders += 1;
    prev.totalUsd = Number((prev.totalUsd + Number(pi.total || 0)).toFixed(2));
    customerMap.set(cKey, prev);
  }
  const topCustomers = Array.from(customerMap.values())
    .sort((a, b) => b.totalUsd - a.totalUsd)
    .slice(0, 8);

  // 4. Top Products (by USD & Qty)
  const productMap = new Map<string, { model: string; name: string; qty: number; totalUsd: number }>();
  for (const pi of confirmedPis) {
    for (const it of pi.items || []) {
      const key = it.model || it.itemName;
      const prev = productMap.get(key) || {
        model: it.model || '-',
        name: it.itemName,
        qty: 0,
        totalUsd: 0,
      };
      prev.qty += Number(it.quantity || 0);
      prev.totalUsd = Number((prev.totalUsd + Number(it.total || 0)).toFixed(2));
      productMap.set(key, prev);
    }
  }
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.totalUsd - a.totalUsd)
    .slice(0, 8);

  // 5. Sales Rep Leaderboard (especially useful for manager)
  const repMap = new Map<string, { name: string; quotes: number; confirmedPis: number; totalUsd: number }>();
  for (const q of quotes) {
    const rName = q.fromName || q.createdBy?.name || '未分配';
    const rKey = String(q.createdBy?._id || rName);
    const prev = repMap.get(rKey) || { name: rName, quotes: 0, confirmedPis: 0, totalUsd: 0 };
    prev.quotes += 1;
    repMap.set(rKey, prev);
  }
  for (const pi of confirmedPis) {
    const rName = pi.fromName || pi.createdBy?.name || '未分配';
    const rKey = String(pi.createdBy?._id || rName);
    const prev = repMap.get(rKey) || { name: rName, quotes: 0, confirmedPis: 0, totalUsd: 0 };
    prev.confirmedPis += 1;
    prev.totalUsd = Number((prev.totalUsd + Number(pi.total || 0)).toFixed(2));
    repMap.set(rKey, prev);
  }
  const salesLeaderboard = Array.from(repMap.values()).sort((a, b) => b.totalUsd - a.totalUsd);

  // 6. Fulfillment Status & Overdue Alerts
  const today = moment().startOf('day');
  const activeTasks = tasks.filter((t: any) => t.status !== 'ready' && t.status !== 'cancelled');
  const dueAlerts = activeTasks
    .map((t: any) => {
      const daysLeft = t.expectedReadyDate
        ? moment(t.expectedReadyDate).startOf('day').diff(today, 'days')
        : 999;
      return {
        _id: t._id,
        taskNo: t.taskNo,
        itemName: t.itemName,
        clientName: t.clientName || t.client?.name || '-',
        supplyType: t.supplyType,
        supplierName: t.supplierName || '-',
        quantity: t.quantity,
        status: t.status,
        expectedReadyDate: t.expectedReadyDate,
        daysLeft,
      };
    })
    .filter((t: any) => t.daysLeft <= 7)
    .sort((a: any, b: any) => a.daysLeft - b.daysLeft);

  return res.status(200).json({
    success: true,
    result: {
      role,
      kpis: {
        totalClients: clients.length,
        totalLeads: leads.length,
        totalQuotes: quotes.length,
        totalPis: pis.length,
        confirmedPis: confirmedPis.length,
        totalPiUsd: Number(totalPiUsd.toFixed(2)),
        totalCollectedUsd: Number((totalDepositCollectedUsd + totalBalanceCollectedUsd).toFixed(2)),
        totalInvoiceUsd: Number(totalInvoiceUsd.toFixed(2)),
        estimatedProfitUsd,
        estimatedMarginPercent,
        activeTasksCount: activeTasks.length,
        overdueCount: dueAlerts.filter((d: any) => d.daysLeft < 0).length,
      },
      funnel,
      monthlyTrend: Array.from(monthlyMap.values()),
      topCustomers,
      topProducts,
      salesLeaderboard,
      dueAlerts,
    },
    message: '外贸业务统计数据加载成功',
  });
}

module.exports = { getTradeStats };
