const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const ExcelJS = require('exceljs');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { logActivity } = require('@/services/auditLogger');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const uploadDir = path.join(__dirname, '../../../public/uploads/products');
fs.mkdirSync(uploadDir, { recursive: true });

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req: any, file: any, cb: any) => {
    if (file?.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('仅支持上传图片文件'));
    }
  },
}).single('file');

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
}).single('file');

function normalizeProductPayload(body: Record<string, any>) {
  const data: Record<string, any> = { ...body };
  const L = Number(data.pkgLengthMm || 0);
  const W = Number(data.pkgWidthMm || 0);
  const H = Number(data.pkgHeightMm || 0);

  if (L > 0 && W > 0 && H > 0) {
    data.cbmPerUnit = Number(((L * W * H) / 1_000_000_000).toFixed(4));
  } else if (data.cbmPerUnit !== undefined) {
    data.cbmPerUnit = Number(data.cbmPerUnit || 0);
  }

  // Compose specificationEn from structured specFields when provided
  if (Array.isArray(data.specFields)) {
    const cleanedSpecs = data.specFields
      .map((s: any) => ({
        label: String(s?.label || '').trim(),
        value: String(s?.value || '').trim(),
      }))
      .filter((s: any) => s.label || s.value);
    data.specFields = cleanedSpecs;
    const composed = cleanedSpecs
      .filter((s: any) => s.value)
      .map((s: any) => (s.label ? `${s.label}: ${s.value}` : s.value))
      .join('\n');
    if (composed) {
      data.specificationEn = composed;
    }
  }

  // Normalize suppliers array & sync default costPrice
  if (Array.isArray(data.suppliers) && data.suppliers.length > 0) {
    const cleaned = data.suppliers
      .filter((s: any) => s && s.supplierName)
      .map((s: any, idx: number) => ({
        supplier: s.supplier || undefined,
        supplierName: String(s.supplierName).trim(),
        supplierModel: String(s.supplierModel || '').trim(),
        moq: Number(s.moq || 1),
        purchasePriceRmb: Number(s.purchasePriceRmb || 0),
        leadTimeDays: Number(s.leadTimeDays || 15),
        isDefault: Boolean(s.isDefault) || idx === 0,
        notes: String(s.notes || ''),
      }));
    const defaultSup = cleaned.find((s: any) => s.isDefault) || cleaned[0];
    data.suppliers = cleaned;
    if (defaultSup && (!data.costPrice || Number(data.costPrice) === 0)) {
      data.costPrice = defaultSup.purchasePriceRmb;
    }
    if (defaultSup && (!data.moq || Number(data.moq) <= 1)) {
      data.moq = defaultSup.moq || 1;
    }
  }

  const costRmb = Number(data.costPrice || 0);
  const rate = Number(data.defaultExchangeRate || 7.2) || 7.2;
  const markup = Number(data.defaultMarkup || 1.1) || 1.1;

  if ((!data.price || Number(data.price) === 0) && costRmb > 0) {
    data.price = Number(((costRmb / rate) * markup).toFixed(2));
  }

  if (data.nameEn && !data.description) {
    data.description = data.nameEn;
  } else if (data.description && !data.nameEn) {
    data.nameEn = data.description;
  }

  if (!data.name && data.nameEn) {
    data.name = data.nameEn;
  }

  return data;
}

function modelController() {
  const Model = mongoose.model('Product');
  const ProductCategory = mongoose.model('ProductCategory');
  const methods = createCRUDController('Product');

  methods.create = async (req: Request, res: Response) => {
    const payload = normalizeProductPayload(req.body || {});
    if (payload.category && !payload.categoryMajor) {
      const cat = await ProductCategory.findById(payload.category).exec();
      if (cat?.name) payload.categoryMajor = cat.name;
    }
    const result = await new Model({
      ...payload,
      removed: false,
      createdBy: (req as AuthenticatedRequest).admin?._id,
      created: new Date(),
      updated: new Date(),
    }).save();

    await logActivity(req, {
      module: 'product',
      action: '新建产品档案',
      targetId: String(result._id),
      targetLabel: `${result.sku || ''} ${result.nameEn || result.name}`.trim(),
      detail: `参考售价 $${result.price || 0}，${result.supplyType === 'outsourced' ? '外购' : '自产'}`,
    });

    return res.status(200).json({
      success: true,
      result,
      message: '产品档案创建成功',
    });
  };

  methods.update = async (req: Request, res: Response) => {
    const payload = normalizeProductPayload(req.body || {});
    delete payload._id;
    delete payload.createdBy;
    delete payload.created;
    payload.updated = new Date();

    if (payload.category && !payload.categoryMajor) {
      const cat = await ProductCategory.findById(payload.category).exec();
      if (cat?.name) payload.categoryMajor = cat.name;
    }

    const result = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      { $set: payload },
      { new: true }
    ).exec();

    if (!result) {
      return res.status(404).json({ success: false, result: null, message: '未找到该产品' });
    }
    return res.status(200).json({
      success: true,
      result,
      message: '产品档案已更新',
    });
  };

  methods.uploadImage = (req: Request, res: Response) => {
    imageUpload(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({
          success: false,
          result: null,
          message: err?.message || '图片上传失败',
        });
      }
      const file = (req as any).file;
      if (!file || !file.buffer) {
        return res.status(400).json({
          success: false,
          result: null,
          message: '请选择要上传的图片文件',
        });
      }
      // Content-hash deduplication: identical product photos reuse the same file on disk
      const hash = crypto.createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);
      const rawExt = path.extname(file.originalname || '.jpg').toLowerCase();
      const ext = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(rawExt) ? rawExt : '.jpg';
      const filename = `prod_${hash}${ext}`;
      const fullPath = path.join(uploadDir, filename);
      const deduplicated = fs.existsSync(fullPath);
      if (!deduplicated) {
        fs.writeFileSync(fullPath, file.buffer);
      }
      return res.status(200).json({
        success: true,
        result: {
          filename,
          url: `/uploads/products/${filename}`,
          size: file.buffer.length,
          deduplicated,
        },
        message: deduplicated ? '图片秒传成功（已复用去重文件）' : '图片上传成功',
      });
    });
  };

  methods.downloadTemplate = async (_req: Request, res: Response) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('产品导入模板');
    ws.columns = [
      { header: '型号(Model/SKU)*', key: 'sku', width: 16 },
      { header: '中文品名*', key: 'name', width: 22 },
      { header: '英文品名(Description)', key: 'nameEn', width: 32 },
      { header: '英文规格(Specification)', key: 'specificationEn', width: 42 },
      { header: '外箱长L(mm)', key: 'pkgLengthMm', width: 13 },
      { header: '外箱宽W(mm)', key: 'pkgWidthMm', width: 13 },
      { header: '外箱高H(mm)', key: 'pkgHeightMm', width: 13 },
      { header: '单台毛重G.W(KG)', key: 'gwPerUnitKg', width: 16 },
      { header: '单台净重N.W(KG)', key: 'nwPerUnitKg', width: 16 },
      { header: '产品大类', key: 'categoryMajor', width: 20 },
      { header: '产品小类', key: 'categoryMinor', width: 26 },
      { header: '供货方式(自产/外购)', key: 'supplyType', width: 18 },
      { header: '采购来源(供应商或自营工厂)', key: 'supplierName', width: 24 },
      { header: '供应商型号', key: 'supplierModel', width: 16 },
      { header: 'MOQ', key: 'moq', width: 10 },
      { header: '采购底价(RMB)', key: 'purchasePriceRmb', width: 15 },
      { header: '美金指导价(USD，留空自动算)', key: 'price', width: 24 },
    ];
    ws.addRow({
      sku: 'E3D-1A',
      name: '4盘电热风炉',
      nameEn: '4 tray Electric Convection Oven',
      specificationEn:
        'Temperature:Room~300℃\nTime Control Function,Spray Function\nInner size: 460*370*350mm\nTray size:435*315mm*4PCS\n220-240V,50HZ, 2.5KW',
      pkgLengthMm: 755,
      pkgWidthMm: 710,
      pkgHeightMm: 660,
      gwPerUnitKg: 46,
      nwPerUnitKg: 39.5,
      categoryMajor: 'Bakery Equipment',
      categoryMinor: 'Countertop Convection Oven',
      supplyType: '外购',
      supplierName: 'AAA',
      supplierModel: 'AAA-4A',
      moq: 1,
      purchasePriceRmb: 2180,
      price: 333,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="product_import_template.xlsx"'
    );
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

        let createdCount = 0;
        let updatedCount = 0;
        const errors: string[] = [];

        const rows: any[] = [];
        ws.eachRow((row: any, rowNumber: number) => {
          if (rowNumber === 1) return;
          const cellVal = (idx: number) => {
            const v = row.getCell(idx).value;
            if (v && typeof v === 'object' && 'richText' in v) {
              return v.richText.map((r: any) => r.text).join('');
            }
            if (v && typeof v === 'object' && 'result' in v) return v.result;
            return v ?? '';
          };
          const sku = String(cellVal(1) || '').trim();
          const name = String(cellVal(2) || '').trim();
          const nameEn = String(cellVal(3) || '').trim();
          if (!sku && !name && !nameEn) return;
          rows.push({
            rowNumber,
            sku,
            name: name || nameEn || sku,
            nameEn: nameEn || name,
            specificationEn: String(cellVal(4) || '').trim(),
            pkgLengthMm: Number(cellVal(5) || 0),
            pkgWidthMm: Number(cellVal(6) || 0),
            pkgHeightMm: Number(cellVal(7) || 0),
            gwPerUnitKg: Number(cellVal(8) || 0),
            nwPerUnitKg: Number(cellVal(9) || 0),
            categoryMajor: String(cellVal(10) || '').trim(),
            categoryMinor: String(cellVal(11) || '').trim(),
            supplyTypeRaw: String(cellVal(12) || '').trim(),
            supplierName: String(cellVal(13) || '').trim(),
            supplierModel: String(cellVal(14) || '').trim(),
            moq: Number(cellVal(15) || 1),
            purchasePriceRmb: Number(cellVal(16) || 0),
            price: Number(cellVal(17) || 0),
          });
        });

        for (const r of rows) {
          try {
            const supplyType =
              r.supplyTypeRaw.includes('外') || r.supplyTypeRaw.toLowerCase() === 'outsourced'
                ? 'outsourced'
                : 'self_produced';

            let categoryId = undefined;
            if (r.categoryMajor) {
              let cat = await ProductCategory.findOne({
                name: r.categoryMajor,
                removed: false,
              }).exec();
              if (!cat) {
                cat = await new ProductCategory({
                  name: r.categoryMajor,
                  description: r.categoryMajor,
                  color: 'blue',
                  enabled: true,
                  removed: false,
                  createdBy: (req as AuthenticatedRequest).admin?._id,
                }).save();
              }
              categoryId = cat._id;
            }

            const supplierEntry = r.supplierName
              ? {
                  supplierName: r.supplierName,
                  supplierModel: r.supplierModel,
                  moq: r.moq || 1,
                  purchasePriceRmb: r.purchasePriceRmb || 0,
                  isDefault: true,
                }
              : null;

            const existing = r.sku
              ? await Model.findOne({ sku: r.sku, removed: false }).exec()
              : null;

            if (existing) {
              const suppliers = [...(existing.suppliers || [])];
              if (supplierEntry) {
                const idx = suppliers.findIndex(
                  (s: any) => s.supplierName === supplierEntry.supplierName
                );
                if (idx >= 0) {
                  suppliers[idx] = { ...suppliers[idx], ...supplierEntry };
                } else {
                  suppliers.push({ ...supplierEntry, isDefault: suppliers.length === 0 });
                }
              }
              const payload = normalizeProductPayload({
                ...r,
                category: categoryId || existing.category,
                supplyType,
                suppliers,
                costPrice: r.purchasePriceRmb || existing.costPrice,
                price: r.price || existing.price,
              });
              await Model.findByIdAndUpdate(existing._id, {
                $set: { ...payload, updated: new Date() },
              }).exec();
              updatedCount += 1;
            } else {
              const payload = normalizeProductPayload({
                ...r,
                category: categoryId,
                supplyType,
                suppliers: supplierEntry ? [supplierEntry] : [],
                costPrice: r.purchasePriceRmb || 0,
                price: r.price || 0,
              });
              await new Model({
                ...payload,
                removed: false,
                createdBy: (req as AuthenticatedRequest).admin?._id,
                created: new Date(),
                updated: new Date(),
              }).save();
              createdCount += 1;
            }
          } catch (rowErr: any) {
            errors.push(`第 ${r.rowNumber} 行失败: ${rowErr?.message || '格式错误'}`);
          }
        }

        await logActivity(req, {
          module: 'product',
          action: 'Excel 批量导入产品',
          targetLabel: '产品档案库',
          detail: `新增 ${createdCount} 条，更新 ${updatedCount} 条`,
        });

        return res.status(200).json({
          success: true,
          result: { createdCount, updatedCount, errors },
          message: `导入完成：新增 ${createdCount} 条，更新 ${updatedCount} 条`,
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
