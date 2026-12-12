const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const { catchErrors } = require('@/handlers/errorHandlers');

const router = express.Router();

const adminController = require('@/controllers/coreControllers/adminController');
const settingController = require('@/controllers/coreControllers/settingController');
const dashboardController = require('@/controllers/coreControllers/dashboardController');
const { getTradeStats } = require('@/controllers/coreControllers/dashboardController/tradeStats');

const { img402Upload } = require('@/middlewares/uploadMiddleware');
const { requireRoles } = require('@/middlewares/rbacScope');
const { getTradeProfile, saveTradeProfile } = require('@/services/tradeProfileService');
const { getLiveExchangeRates } = require('@/services/exchangeRateService');
const { logActivity } = require('@/services/auditLogger');

// //_______________________________ Admin management (外贸经理专属) _______________________________

router.route('/admin/list').get(requireRoles('owner'), catchErrors(adminController.list));
router.route('/admin/create').post(requireRoles('owner'), catchErrors(adminController.create));
router.route('/admin/update/:id').patch(requireRoles('owner'), catchErrors(adminController.update));
router.route('/admin/delete/:id').delete(requireRoles('owner'), catchErrors(adminController.delete));
router.route('/admin/read/:id').get(requireRoles('owner'), catchErrors(adminController.read));
router
  .route('/admin/password-update/:id')
  .patch(requireRoles('owner'), catchErrors(adminController.updatePassword));

//_______________________________ Admin Profile _______________________________

router.route('/admin/profile/password').patch(catchErrors(adminController.updateProfilePassword));
router
  .route('/admin/profile/update')
  .patch(
    img402Upload({ fileType: 'image', fieldName: 'photo' }),
    catchErrors(adminController.updateProfile)
  );

// //____________________________________________ API for Global Setting _________________

router.route('/setting/create').post(catchErrors(settingController.create));
router.route('/setting/read/:id').get(catchErrors(settingController.read));
router.route('/setting/update/:id').patch(catchErrors(settingController.update));
//router.route('/setting/delete/:id).delete(catchErrors(settingController.delete));
router.route('/setting/search').get(catchErrors(settingController.search));
router.route('/setting/list').get(catchErrors(settingController.list));
router.route('/setting/listAll').get(catchErrors(settingController.listAll));
router.route('/setting/filter').get(catchErrors(settingController.filter));
router
  .route('/setting/readBySettingKey/:settingKey')
  .get(catchErrors(settingController.readBySettingKey));
router.route('/setting/listBySettingKey').get(catchErrors(settingController.listBySettingKey));
router.route('/setting/updateBySettingKey').patch(catchErrors(settingController.updateBySettingKey));
router.route('/setting/updateBySettingKey/:settingKey').patch(catchErrors(settingController.updateBySettingKey));
router.route('/setting/upload').patch(
  img402Upload({ fileType: 'image', fieldName: 'settingValue' }),
  catchErrors(settingController.updateBySettingKey)
);
router
  .route('/setting/upload/:settingKey')
  .patch(
    img402Upload({ fileType: 'image', fieldName: 'settingValue' }),
    catchErrors(settingController.updateBySettingKey)
  );
router.route('/setting/updateManySetting').patch(catchErrors(settingController.updateManySetting));

// Trade Company Header, Logo Upload & Multi Bank Accounts Profile Settings
const brandLogoDir = path.join(__dirname, '../../public/uploads/brand');
fs.mkdirSync(brandLogoDir, { recursive: true });
const brandLogoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req: any, file: any, cb: any) => {
    if (file?.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('仅支持上传图片格式 Logo (PNG/JPG/WebP/SVG)'));
  },
}).single('file');

router.route('/trade-profile').get(
  catchErrors(async (_req: any, res: any) => {
    const profile = await getTradeProfile();
    return res.status(200).json({ success: true, result: profile, message: 'OK' });
  })
);
router.route('/trade-profile').patch(
  requireRoles('owner'),
  catchErrors(async (req: any, res: any) => {
    const profile = await saveTradeProfile(req.body || {});
    await logActivity(req, {
      module: 'settings',
      action: '更新公司品牌抬头与收款银行账户',
      targetLabel: profile.companyNameZh || profile.companyNameEn,
      detail: `共配置 ${(profile.bankAccounts || []).length} 个收款银行账户，默认汇率:${profile.defaultExchangeRate}`,
    });
    return res.status(200).json({
      success: true,
      result: profile,
      message: '公司品牌配置与收款银行账户已保存（全站抬头与 PI / 发票导出立即生效）',
    });
  })
);
router.route('/trade-profile/upload-logo').post(requireRoles('owner'), (req: any, res: any) => {
  brandLogoUpload(req, res, async (err: any) => {
    if (err || !req.file?.buffer) {
      return res.status(400).json({
        success: false,
        result: null,
        message: err?.message || '请选择要上传的公司 Logo 图片',
      });
    }
    try {
      const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 14);
      const rawExt = path.extname(req.file.originalname || '.png').toLowerCase();
      const ext = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(rawExt) ? rawExt : '.png';
      const filename = `logo_${hash}${ext}`;
      const fullPath = path.join(brandLogoDir, filename);
      if (!fs.existsSync(fullPath)) {
        fs.writeFileSync(fullPath, req.file.buffer);
      }
      const logoUrl = `/uploads/brand/${filename}`;
      const profile = await saveTradeProfile({ logoUrl });
      await logActivity(req, {
        module: 'settings',
        action: '上传自定义公司 Logo',
        targetLabel: profile.brandLogoText || '公司 Logo',
        detail: `Logo 路径：${logoUrl}`,
      });
      return res.status(200).json({
        success: true,
        result: { logoUrl, profile },
        message: '公司 Logo 上传成功，全站及单证导出已生效',
      });
    } catch (e: any) {
      return res.status(500).json({
        success: false,
        result: null,
        message: e?.message || 'Logo 保存失败',
      });
    }
  });
});

// Live Free Exchange Rates & Dynamic World Currencies (160+ currencies, 1h cache, ?refresh=1 to force)
router.route('/exchange-rates').get(
  catchErrors(async (req: any, res: any) => {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await getLiveExchangeRates(force);
    return res.status(200).json({
      success: true,
      result: data,
      message: data.isFallback ? '当前离线，已返回默认参考汇率' : '实时汇率获取成功',
    });
  })
);

// Dashboard Analytics
router.route('/dashboard/trade-stats').get(catchErrors(getTradeStats));
router.route('/dashboard/overview').get(catchErrors(dashboardController.getOverview));
router.route('/dashboard/revenue-chart').get(catchErrors(dashboardController.getRevenueChart));
router.route('/dashboard/top-products').get(catchErrors(dashboardController.getTopProducts));
router.route('/dashboard/low-stock').get(catchErrors(dashboardController.getLowStockAlerts));
router.route('/dashboard/inventory-valuation').get(catchErrors(dashboardController.getInventoryValuation));
router.route('/dashboard/payment-breakdown').get(catchErrors(dashboardController.getPaymentBreakdown));
router.route('/dashboard/top-customers').get(catchErrors(dashboardController.getTopCustomers));

module.exports = router;

export {};
