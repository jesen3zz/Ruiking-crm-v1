const express = require('express');

const router = express.Router();

const { catchErrors } = require('@/handlers/errorHandlers');
const adminAuth = require('@/controllers/coreControllers/adminAuth');
const setup = require('@/controllers/coreControllers/setup');
const { requireDatabase } = require('@/config/database');
const { getTradeProfile } = require('@/services/tradeProfileService');

const rateLimit = require('express-rate-limit');
const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

router.route('/setup/status').get(catchErrors(setup.setupStatus));
router.route('/setup').post(setupLimiter, catchErrors(setup.runSetup));
router.route('/public/brand').get(
  catchErrors(async (_req: any, res: any) => {
    const profile = await getTradeProfile();
    return res.status(200).json({
      success: true,
      result: {
        brandLogoText: profile.brandLogoText,
        companyNameZh: profile.companyNameZh,
        companyNameEn: profile.companyNameEn,
        logoUrl: profile.logoUrl || '',
      },
      message: 'OK',
    });
  })
);

router.use(requireDatabase);

router.route('/login').post(catchErrors(adminAuth.login));

router.route('/forgetpassword').post(catchErrors(adminAuth.forgetPassword));
router.route('/resetpassword').post(catchErrors(adminAuth.resetPassword));

router.route('/logout').post(adminAuth.isValidAuthToken, catchErrors(adminAuth.logout));

module.exports = router;

export {};
