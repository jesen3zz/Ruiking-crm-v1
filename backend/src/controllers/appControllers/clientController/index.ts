const mongoose = require('mongoose');
const multer = require('multer');
const ExcelJS = require('exceljs');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { buildScopeFilter } = require('@/middlewares/rbacScope');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const summary = require('./summary');

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
}).single('file');

function modelController() {
  const Model = mongoose.model('Client');
  const methods = createCRUDController('Client');

  methods.summary = (req: Request, res: Response) => summary(Model, req, res);

  methods.downloadTemplate = async (_req: Request, res: Response) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('客户导入模板');
    ws.columns = [
      { header: '客户名称 / 公司名*', key: 'name', width: 28 },
      { header: '国家 / 地区', key: 'country', width: 16 },
      { header: '电话 / WhatsApp', key: 'phone', width: 20 },
      { header: '邮箱 (Email)', key: 'email', width: 26 },
      { header: '地址 (Address)', key: 'address', width: 38 },
    ];
    ws.addRow({
      name: 'ABC Bakery Supplies LLC',
      country: 'US',
      phone: '+1 310 555 0199',
      email: 'buyer@abcbakery.com',
      address: '1200 Sunset Blvd, Los Angeles, CA',
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="client_import_template.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  };

  methods.importExcel = (req: Request, res: Response) => {
    excelUpload(req, res, async (err: any) => {
      if (err || !(req as any).file) {
        return res.status(400).json({
          success: false,
          result: null,
          message: err?.message || '请上传 .xlsx 文件',
        });
      }

      try {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load((req as any).file.buffer);
        const ws = wb.worksheets[0];
        if (!ws) {
          return res.status(400).json({ success: false, result: null, message: '表格为空' });
        }

        const adminId = (req as AuthenticatedRequest).admin?._id;
        const scopeFilter = buildScopeFilter('Client', req);
        let createdCount = 0;
        let updatedCount = 0;
        const rows: any[] = [];

        ws.eachRow((row: any, rowNumber: number) => {
          if (rowNumber === 1) return;
          const cellVal = (idx: number) => {
            const v = row.getCell(idx).value;
            if (v && typeof v === 'object' && 'richText' in v) {
              return v.richText.map((r: any) => r.text).join('');
            }
            if (v && typeof v === 'object' && 'text' in v) return v.text;
            if (v && typeof v === 'object' && 'result' in v) return v.result;
            return v ?? '';
          };
          const name = String(cellVal(1) || '').trim();
          if (!name) return;
          rows.push({
            name,
            country: String(cellVal(2) || '').trim(),
            phone: String(cellVal(3) || '').trim(),
            email: String(cellVal(4) || '').trim(),
            address: String(cellVal(5) || '').trim(),
          });
        });

        for (const r of rows) {
          const dupClauses: any[] = [{ name: r.name }];
          if (r.email) dupClauses.push({ email: r.email });

          const andClauses: any[] = [{ removed: false }, { $or: dupClauses }];
          if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);

          const existing = await Model.findOne({ $and: andClauses }).exec();
          if (existing) {
            await Model.findByIdAndUpdate(existing._id, {
              $set: {
                country: r.country || existing.country,
                phone: r.phone || existing.phone,
                email: r.email || existing.email,
                address: r.address || existing.address,
                updated: new Date(),
              },
            }).exec();
            updatedCount += 1;
          } else {
            await new Model({
              ...r,
              removed: false,
              enabled: true,
              createdBy: adminId,
              assigned: adminId,
              created: new Date(),
              updated: new Date(),
            }).save();
            createdCount += 1;
          }
        }

        await logActivity(req, {
          module: 'client',
          action: 'Excel 批量导入客户',
          targetLabel: '客户信息库',
          detail: `新增 ${createdCount} 位，更新 ${updatedCount} 位`,
        });

        return res.status(200).json({
          success: true,
          result: { createdCount, updatedCount },
          message: `客户导入完成：新增 ${createdCount} 位，更新 ${updatedCount} 位`,
        });
      } catch (e: any) {
        return res.status(400).json({
          success: false,
          result: null,
          message: e?.message || 'Excel 解析失败',
        });
      }
    });
  };

  // List clients with aggregated PI & follow-up progress (role-scoped; owner may filter by ?salesId=...)
  methods.progressBoard = async (req: Request, res: Response) => {
    const scopeFilter = buildScopeFilter('Client', req);
    const admin = (req as AuthenticatedRequest).admin as any;
    const role = admin?.role || 'owner';

    const andClauses: Record<string, unknown>[] = [{ removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) {
      andClauses.push(scopeFilter);
    }
    const salesId = String(req.query.salesId || '').trim();
    if (role === 'owner' && salesId && mongoose.isValidObjectId(salesId)) {
      andClauses.push({ $or: [{ assigned: salesId }, { createdBy: salesId }] });
    }

    const query = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };
    const clients: any[] = await Model.find(query).sort({ updated: -1, created: -1 }).limit(200).exec();
    const clientIds = clients.map((c) => c._id);

    if (clientIds.length === 0) {
      return res.status(200).json({
        success: true,
        result: [],
        message: '暂无客户数据',
      });
    }

    const SalesOrder = mongoose.model('SalesOrder');
    const Lead = mongoose.model('Lead');
    const Quote = mongoose.model('Quote');
    const FulfillmentTask = mongoose.model('FulfillmentTask');

    const piScope = buildScopeFilter('SalesOrder', req);
    const leadScope = buildScopeFilter('Lead', req);
    const quoteScope = buildScopeFilter('Quote', req);

    const buildInQuery = (scope: Record<string, unknown>) => {
      const clauses: Record<string, unknown>[] = [{ removed: false, client: { $in: clientIds } }];
      if (scope && Object.keys(scope).length > 0) clauses.push(scope);
      return clauses.length === 1 ? clauses[0] : { $and: clauses };
    };

    const [pis, leads, quotes] = await Promise.all([
      SalesOrder.find(buildInQuery(piScope)).sort({ updated: -1, created: -1 }).exec(),
      Lead.find(buildInQuery(leadScope)).sort({ updated: -1, created: -1 }).exec(),
      Quote.find(buildInQuery(quoteScope)).select('_id client status total currency quoteCode number year created').sort({ created: -1 }).exec(),
    ]);

    const piIds = pis.map((p: any) => p._id);
    const tasks = piIds.length
      ? await FulfillmentTask.find({
          pi: { $in: piIds },
          removed: false,
          status: { $ne: 'cancelled' },
        }).exec()
      : [];

    const taskStatsByPi = new Map<
      string,
      { total: number; ready: number; inProgress: number; pending: number; alerts: number }
    >();
    for (const t of tasks) {
      const pid = String(typeof t.pi === 'object' && t.pi ? t.pi._id : t.pi);
      const st = taskStatsByPi.get(pid) || { total: 0, ready: 0, inProgress: 0, pending: 0, alerts: 0 };
      st.total += 1;
      if (t.status === 'ready') st.ready += 1;
      else if (t.status === 'in_progress') st.inProgress += 1;
      else st.pending += 1;
      if (t.changeAlert && t.changeAlert !== 'none') st.alerts += 1;
      taskStatsByPi.set(pid, st);
    }

    const pisByClient = new Map<string, any[]>();
    for (const p of pis) {
      const cid = String(typeof p.client === 'object' && p.client ? p.client._id : p.client);
      const arr = pisByClient.get(cid) || [];
      arr.push(p);
      pisByClient.set(cid, arr);
    }

    const leadsByClient = new Map<string, any[]>();
    for (const l of leads) {
      const cid = String(typeof l.client === 'object' && l.client ? l.client._id : l.client);
      const arr = leadsByClient.get(cid) || [];
      arr.push(l);
      leadsByClient.set(cid, arr);
    }

    const quotesByClient = new Map<string, any[]>();
    for (const q of quotes) {
      const cid = String(typeof q.client === 'object' && q.client ? q.client._id : q.client);
      const arr = quotesByClient.get(cid) || [];
      arr.push(q);
      quotesByClient.set(cid, arr);
    }

    const enriched = clients.map((c: any) => {
      const obj = c.toObject();
      const cid = String(c._id);
      const clientPis = pisByClient.get(cid) || [];
      const clientLeads = leadsByClient.get(cid) || [];
      const clientQuotes = quotesByClient.get(cid) || [];

      const activePis = clientPis.filter(
        (p: any) => !['shipped', 'delivered', 'cancelled'].includes(p.status)
      );
      const primaryPi = activePis[0] || clientPis[0] || null;

      // Find latest follow-up across all PIs and Leads for this client
      let latestFollowUp: any = null;
      const considerLog = (log: any, source: 'pi' | 'lead', sourceLabel: string) => {
        if (!log || !log.content) return;
        const ts = log.createdAt ? new Date(log.createdAt).getTime() : 0;
        if (!latestFollowUp || ts > latestFollowUp._ts) {
          latestFollowUp = {
            _ts: ts,
            source,
            sourceLabel,
            content: log.content,
            nextFollowDate: log.nextFollowDate || null,
            createdByName: log.createdByName || '',
            createdAt: log.createdAt || null,
          };
        }
      };

      for (const p of clientPis) {
        const label = p.piCode || `PI-${p.year}-${String(p.number).padStart(4, '0')}`;
        for (const log of p.followUpLogs || []) {
          considerLog(log, 'pi', label);
        }
      }
      for (const l of clientLeads) {
        for (const log of l.followUpLogs || []) {
          considerLog(log, 'lead', l.firstName || '线索');
        }
      }

      if (latestFollowUp) {
        delete latestFollowUp._ts;
      }

      obj.progressSummary = {
        piCount: clientPis.length,
        activePiCount: activePis.length,
        leadCount: clientLeads.length,
        quoteCount: clientQuotes.length,
        latestPi: primaryPi
          ? {
              _id: primaryPi._id,
              piCode:
                primaryPi.piCode ||
                `PI-${primaryPi.year}-${String(primaryPi.number).padStart(4, '0')}`,
              version: primaryPi.version || 1,
              status: primaryPi.status,
              total: primaryPi.total || 0,
              currency: primaryPi.currency || 'USD',
              depositConfirmed: Boolean(primaryPi.depositConfirmed),
              balanceConfirmed: Boolean(primaryPi.balanceConfirmed),
              productionReady: Boolean(primaryPi.productionReady),
              convertedInvoice: primaryPi.convertedInvoice || null,
              updated: primaryPi.updated,
              taskProgress: taskStatsByPi.get(String(primaryPi._id)) || {
                total: 0,
                ready: 0,
                inProgress: 0,
                pending: 0,
                alerts: 0,
              },
            }
          : null,
        latestFollowUp,
      };
      return obj;
    });

    return res.status(200).json({
      success: true,
      result: enriched,
      message: '客户跟进进度加载成功',
    });
  };

  // Single client full follow-up view: client info + all PIs (with tasks & follow-up logs) + leads + quotes
  methods.getClientProgress = async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, result: null, message: '无效的客户 ID' });
    }
    const scopeFilter = buildScopeFilter('Client', req);
    const andClauses: Record<string, unknown>[] = [{ _id: req.params.id, removed: false }];
    if (scopeFilter && Object.keys(scopeFilter).length > 0) andClauses.push(scopeFilter);
    const clientQuery = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const client: any = await Model.findOne(clientQuery).exec();
    if (!client) {
      return res.status(404).json({ success: false, result: null, message: '未找到该客户或无权限查看' });
    }

    const SalesOrder = mongoose.model('SalesOrder');
    const Lead = mongoose.model('Lead');
    const Quote = mongoose.model('Quote');
    const FulfillmentTask = mongoose.model('FulfillmentTask');

    const piScope = buildScopeFilter('SalesOrder', req);
    const leadScope = buildScopeFilter('Lead', req);
    const quoteScope = buildScopeFilter('Quote', req);

    const buildScoped = (scope: Record<string, unknown>) => {
      const clauses: Record<string, unknown>[] = [{ removed: false, client: client._id }];
      if (scope && Object.keys(scope).length > 0) clauses.push(scope);
      return clauses.length === 1 ? clauses[0] : { $and: clauses };
    };

    const [pis, leads, quotes] = await Promise.all([
      SalesOrder.find(buildScoped(piScope)).sort({ updated: -1, created: -1 }).exec(),
      Lead.find(buildScoped(leadScope)).sort({ updated: -1, created: -1 }).exec(),
      Quote.find(buildScoped(quoteScope)).sort({ created: -1 }).exec(),
    ]);

    const piIds = pis.map((p: any) => p._id);
    const allTasks = piIds.length
      ? await FulfillmentTask.find({
          pi: { $in: piIds },
          removed: false,
          status: { $ne: 'cancelled' },
        })
          .sort({ created: 1 })
          .exec()
      : [];

    const tasksByPi = new Map<string, any[]>();
    for (const t of allTasks) {
      const pid = String(typeof t.pi === 'object' && t.pi ? t.pi._id : t.pi);
      const arr = tasksByPi.get(pid) || [];
      arr.push(t);
      tasksByPi.set(pid, arr);
    }

    const enrichedPis = pis.map((p: any) => {
      const obj = p.toObject();
      const piTasks = tasksByPi.get(String(p._id)) || [];
      const ready = piTasks.filter((t: any) => t.status === 'ready').length;
      const inProgress = piTasks.filter((t: any) => t.status === 'in_progress').length;
      const pending = piTasks.filter((t: any) => t.status === 'pending').length;
      const alerts = piTasks.filter((t: any) => t.changeAlert && t.changeAlert !== 'none').length;
      obj.tasks = piTasks;
      obj.taskProgress = { total: piTasks.length, ready, inProgress, pending, alerts };
      return obj;
    });

    return res.status(200).json({
      success: true,
      result: {
        client,
        pis: enrichedPis,
        leads,
        quotes,
      },
      message: '客户跟进详情加载成功',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
