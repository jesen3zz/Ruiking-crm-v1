const express = require('express');

const { catchErrors } = require('@/handlers/errorHandlers');

const router = express.Router();

const adminController = require('@/controllers/coreControllers/adminController');
const settingController = require('@/controllers/coreControllers/settingController');
const dashboardController = require('@/controllers/coreControllers/dashboardController');
const { getTradeStats } = require('@/controllers/coreControllers/dashboardController/tradeStats');

const { img402Upload } = require('@/middlewares/uploadMiddleware');
const { requireRoles } = require('@/middlewares/rbacScope');
const { getTradeProfile, saveTradeProfile } = require('@/services/tradeProfileService');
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

// Trade Company Header & Bank Account Profile Settings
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
      action: '更新公司抬头与美金银行账户',
      targetLabel: profile.companyNameEn,
      detail: `默认汇率:${profile.defaultExchangeRate}，开户行:${profile.bankName || '未填'}`,
    });
    return res.status(200).json({
      success: true,
      result: profile,
      message: '公司抬头与美金收款账户已保存（导出 PI / Commercial Invoice 时立即生效）',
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
