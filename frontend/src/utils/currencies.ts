export interface CurrencyOption {
  code: string;
  symbol: string;
  nameZh: string;
  defaultRateToCny: number; // 1 unit of this currency = X RMB
}

export const POPULAR_CURRENCIES: CurrencyOption[] = [
  { code: 'USD', symbol: '$', nameZh: '美元', defaultRateToCny: 7.2 },
  { code: 'CNY', symbol: '¥', nameZh: '人民币', defaultRateToCny: 1 },
  { code: 'JPY', symbol: '¥', nameZh: '日元', defaultRateToCny: 0.048 },
  { code: 'EUR', symbol: '€', nameZh: '欧元', defaultRateToCny: 7.8 },
  { code: 'GBP', symbol: '£', nameZh: '英镑', defaultRateToCny: 9.1 },
  { code: 'HKD', symbol: 'HK$', nameZh: '港币', defaultRateToCny: 0.92 },
  { code: 'AUD', symbol: 'A$', nameZh: '澳元', defaultRateToCny: 4.7 },
  { code: 'CAD', symbol: 'C$', nameZh: '加元', defaultRateToCny: 5.2 },
  { code: 'SGD', symbol: 'S$', nameZh: '新加坡元', defaultRateToCny: 5.35 },
  { code: 'AED', symbol: 'AED ', nameZh: '阿联酋迪拉姆', defaultRateToCny: 1.96 },
  { code: 'SAR', symbol: 'SAR ', nameZh: '沙特里亚尔', defaultRateToCny: 1.92 },
  { code: 'KRW', symbol: '₩', nameZh: '韩元', defaultRateToCny: 0.0052 },
  { code: 'RUB', symbol: '₽', nameZh: '俄罗斯卢布', defaultRateToCny: 0.075 },
];

const CURRENCY_MAP = new Map(POPULAR_CURRENCIES.map((c) => [c.code, c]));

export function getCurrencyMeta(code?: string): CurrencyOption {
  const key = String(code || 'USD').toUpperCase();
  return CURRENCY_MAP.get(key) || { code: key, symbol: `${key} `, nameZh: key, defaultRateToCny: 7.2 };
}

export function getCurrencySymbol(code?: string): string {
  return getCurrencyMeta(code).symbol;
}

export function formatTradeMoney(amount: unknown, code?: string): string {
  const num = Number(amount || 0);
  const meta = getCurrencyMeta(code);
  const decimals = meta.code === 'JPY' || meta.code === 'KRW' ? 0 : 2;
  return `${meta.symbol}${num.toFixed(decimals)}`;
}
