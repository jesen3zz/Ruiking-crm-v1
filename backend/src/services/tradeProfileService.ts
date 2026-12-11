const mongoose = require('mongoose');

export interface TradeProfileConfig {
  brandLogoText: string;
  companyNameEn: string;
  operationAddress: string;
  factoryAddress: string;
  defaultTradeTerm: string;
  defaultExchangeRate: number;
  defaultMarkupFactor: number;
  bankBeneficiary: string;
  bankName: string;
  bankAddress: string;
  bankAccountNo: string;
  bankSwiftCode: string;
  bankNotes: string;
}

export const DEFAULT_TRADE_PROFILE: TradeProfileConfig = {
  brandLogoText: 'RUIKING',
  companyNameEn: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
  operationAddress:
    'Operation Center: Room 4206, Hanyin Plaza, Financial City, Tianhe District, Guangzhou, Guangdong P.R.China',
  factoryAddress:
    'Industrial Park: Ruiking Industrial Park, No. 19 Runke Road, Zhongxin Town, Zengcheng District, Guangzhou',
  defaultTradeTerm:
    'EXW: RUIKING Facility, No.19 Runke Road, Zhongxin Town, District, ZengCheng Guangzhou, China.',
  defaultExchangeRate: 7.2,
  defaultMarkupFactor: 1.1,
  bankBeneficiary: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
  bankName: 'BANK OF CHINA GUANGZHOU BRANCH',
  bankAddress: 'Guangzhou, Guangdong, China',
  bankAccountNo: '',
  bankSwiftCode: '',
  bankNotes: 'Please send T/T bank slip via email/WhatsApp after remittance.',
};

const SETTING_KEY = 'trade_company_profile';

export async function getTradeProfile(): Promise<TradeProfileConfig> {
  try {
    const Setting = mongoose.model('Setting');
    const doc: any = await Setting.findOne({ settingKey: SETTING_KEY, removed: false }).exec();
    if (doc?.settingValue && typeof doc.settingValue === 'object') {
      return { ...DEFAULT_TRADE_PROFILE, ...doc.settingValue };
    }
  } catch {
    // fallback to defaults
  }
  return { ...DEFAULT_TRADE_PROFILE };
}

export async function saveTradeProfile(payload: Partial<TradeProfileConfig>): Promise<TradeProfileConfig> {
  const Setting = mongoose.model('Setting');
  const current = await getTradeProfile();
  const merged: TradeProfileConfig = {
    ...current,
    ...payload,
    defaultExchangeRate: Number(payload.defaultExchangeRate ?? current.defaultExchangeRate ?? 7.2) || 7.2,
    defaultMarkupFactor: Number(payload.defaultMarkupFactor ?? current.defaultMarkupFactor ?? 1.1) || 1.1,
  };

  await Setting.findOneAndUpdate(
    { settingKey: SETTING_KEY },
    {
      $set: {
        settingCategory: 'trade_settings',
        settingKey: SETTING_KEY,
        settingValue: merged,
        valueType: 'Object',
        isCoreSetting: false,
        isPrivate: false,
        enabled: true,
        removed: false,
      },
    },
    { upsert: true, new: true }
  ).exec();

  return merged;
}

module.exports = {
  DEFAULT_TRADE_PROFILE,
  getTradeProfile,
  saveTradeProfile,
};
