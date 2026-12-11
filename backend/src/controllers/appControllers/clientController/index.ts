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

  return methods;
}

module.exports = modelController();

export {};
