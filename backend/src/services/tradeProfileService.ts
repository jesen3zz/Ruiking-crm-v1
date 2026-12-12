const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

export interface BankAccountItem {
  id: string;
  label: string;
  currency: string;
  beneficiary: string;
  bankName: string;
  bankAddress?: string;
  accountNo: string;
  swiftCode?: string;
  notes?: string;
  isDefault?: boolean;
}

export interface TradeProfileConfig {
  brandLogoText: string;
  companyNameZh: string;
  companyNameEn: string;
  logoUrl: string;
  operationAddress: string;
  factoryAddress: string;
  defaultTradeTerm: string;
  defaultExchangeRate: number;
  defaultMarkupFactor: number;
  bankAccounts: BankAccountItem[];
  // Legacy single-account fields (kept for backward compatibility)
  bankBeneficiary: string;
  bankName: string;
  bankAddress: string;
  bankAccountNo: string;
  bankSwiftCode: string;
  bankNotes: string;
}

export const DEFAULT_TRADE_PROFILE: TradeProfileConfig = {
  brandLogoText: 'RUIKING',
  companyNameZh: 'RUIKINGCRM系统',
  companyNameEn: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
  logoUrl: '',
  operationAddress:
    'Operation Center: Room 4206, Hanyin Plaza, Financial City, Tianhe District, Guangzhou, Guangdong P.R.China',
  factoryAddress:
    'Industrial Park: Ruiking Industrial Park, No. 19 Runke Road, Zhongxin Town, Zengcheng District, Guangzhou',
  defaultTradeTerm:
    'EXW: RUIKING Facility, No.19 Runke Road, Zhongxin Town, District, ZengCheng Guangzhou, China.',
  defaultExchangeRate: 7.2,
  defaultMarkupFactor: 1.1,
  bankAccounts: [
    {
      id: 'default_usd',
      label: '默认美金公账 (USD)',
      currency: 'USD',
      beneficiary: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
      bankName: 'BANK OF CHINA GUANGZHOU BRANCH',
      bankAddress: 'Guangzhou, Guangdong, China',
      accountNo: '',
      swiftCode: '',
      notes: 'Please send T/T bank slip via email/WhatsApp after remittance.',
      isDefault: true,
    },
  ],
  bankBeneficiary: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
  bankName: 'BANK OF CHINA GUANGZHOU BRANCH',
  bankAddress: 'Guangzhou, Guangdong, China',
  bankAccountNo: '',
  bankSwiftCode: '',
  bankNotes: 'Please send T/T bank slip via email/WhatsApp after remittance.',
};

const SETTING_KEY = 'trade_company_profile';

function normalizeBankAccounts(raw: any, fallback: TradeProfileConfig): BankAccountItem[] {
  if (Array.isArray(raw)) {
    const cleaned = raw
      .filter((b: any) => b && (b.label || b.bankName || b.accountNo))
      .map((b: any, idx: number) => ({
        id: String(b.id || `bank_${Date.now()}_${idx}`),
        label: String(b.label || b.bankName || `收款账户 ${idx + 1}`).trim(),
        currency: String(b.currency || 'USD').toUpperCase(),
        beneficiary: String(b.beneficiary || fallback.companyNameEn || '').trim(),
        bankName: String(b.bankName || '').trim(),
        bankAddress: String(b.bankAddress || '').trim(),
        accountNo: String(b.accountNo || '').trim(),
        swiftCode: String(b.swiftCode || '').trim(),
        notes: String(b.notes || '').trim(),
        isDefault: Boolean(b.isDefault),
      }));
    if (cleaned.length > 0 && !cleaned.some((b) => b.isDefault)) {
      cleaned[0].isDefault = true;
    }
    return cleaned;
  }

  // Hydrate from legacy fields if bankAccounts not yet saved
  if (fallback.bankName || fallback.bankAccountNo) {
    return [
      {
        id: 'default_usd',
        label: '默认美金公账 (USD)',
        currency: 'USD',
        beneficiary: fallback.bankBeneficiary || fallback.companyNameEn || '',
        bankName: fallback.bankName || '',
        bankAddress: fallback.bankAddress || '',
        accountNo: fallback.bankAccountNo || '',
        swiftCode: fallback.bankSwiftCode || '',
        notes: fallback.bankNotes || '',
        isDefault: true,
      },
    ];
  }
  return [];
}

export async function getTradeProfile(): Promise<TradeProfileConfig> {
  try {
    const Setting = mongoose.model('Setting');
    const doc: any = await Setting.findOne({ settingKey: SETTING_KEY, removed: false }).exec();
    if (doc?.settingValue && typeof doc.settingValue === 'object') {
      const merged = { ...DEFAULT_TRADE_PROFILE, ...doc.settingValue };
      merged.bankAccounts = normalizeBankAccounts(doc.settingValue.bankAccounts, merged);
      return merged;
    }
  } catch {
    // fallback to defaults
  }
  return { ...DEFAULT_TRADE_PROFILE };
}

export function resolveBankAccount(
  profile: TradeProfileConfig,
  bankAccountId?: string,
  currency?: string
): BankAccountItem | null {
  const accounts = Array.isArray(profile.bankAccounts) ? profile.bankAccounts : [];
  if (bankAccountId) {
    const byId = accounts.find((b) => b.id === bankAccountId);
    if (byId) return byId;
  }
  if (currency) {
    const cur = String(currency).toUpperCase();
    const byCurrency = accounts.find((b) => b.currency === cur && b.isDefault) || accounts.find((b) => b.currency === cur);
    if (byCurrency) return byCurrency;
  }
  const def = accounts.find((b) => b.isDefault) || accounts[0];
  if (def && (def.bankName || def.accountNo)) return def;

  if (profile.bankName || profile.bankAccountNo) {
    return {
      id: 'legacy',
      label: '默认收款账户',
      currency: String(currency || 'USD').toUpperCase(),
      beneficiary: profile.bankBeneficiary || profile.companyNameEn || '',
      bankName: profile.bankName || '',
      bankAddress: profile.bankAddress || '',
      accountNo: profile.bankAccountNo || '',
      swiftCode: profile.bankSwiftCode || '',
      notes: profile.bankNotes || '',
      isDefault: true,
    };
  }
  return null;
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

  if (payload.bankAccounts !== undefined) {
    merged.bankAccounts = normalizeBankAccounts(payload.bankAccounts, merged);
    const def = merged.bankAccounts.find((b) => b.isDefault) || merged.bankAccounts[0];
    if (def) {
      merged.bankBeneficiary = def.beneficiary;
      merged.bankName = def.bankName;
      merged.bankAddress = def.bankAddress || '';
      merged.bankAccountNo = def.accountNo;
      merged.bankSwiftCode = def.swiftCode || '';
      merged.bankNotes = def.notes || '';
    }
  }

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

export function getBrandLogoFileInfo(profile: TradeProfileConfig): {
  filePath: string;
  extension: 'png' | 'jpeg' | 'gif' | null;
  dataUri: string;
} {
  const candidates: string[] = [];
  if (profile.logoUrl && profile.logoUrl.startsWith('/uploads/')) {
    candidates.push(path.join(__dirname, '../public', profile.logoUrl));
  }
  candidates.push(path.join(__dirname, '../public/ruiking-logo.png'));

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const rawExt = path.extname(filePath).toLowerCase().replace('.', '');
    const mime =
      rawExt === 'jpg' || rawExt === 'jpeg'
        ? 'image/jpeg'
        : rawExt === 'webp'
        ? 'image/webp'
        : rawExt === 'svg'
        ? 'image/svg+xml'
        : 'image/png';
    const dataUri = `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
    const extension: 'png' | 'jpeg' | 'gif' | null =
      rawExt === 'png'
        ? 'png'
        : rawExt === 'jpg' || rawExt === 'jpeg'
        ? 'jpeg'
        : rawExt === 'gif'
        ? 'gif'
        : null;
    return { filePath, extension, dataUri };
  }
  return { filePath: '', extension: null, dataUri: '' };
}

module.exports = {
  DEFAULT_TRADE_PROFILE,
  getTradeProfile,
  saveTradeProfile,
  resolveBankAccount,
  getBrandLogoFileInfo,
};
