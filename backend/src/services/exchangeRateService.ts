export interface LiveCurrencyItem {
  code: string;
  symbol: string;
  nameZh: string;
  rmbPerUnit: number; // 1 unit of this currency = X RMB
  rateFromCny: number; // 1 RMB = X units of this currency
  popular?: boolean;
}

export interface ExchangeRateSnapshot {
  base: 'CNY';
  provider: string;
  updatedAt: string;
  fetchedAt: string;
  isFallback: boolean;
  ratesToRmb: Record<string, number>;
  currencies: LiveCurrencyItem[];
}

const KNOWN_CURRENCIES: Array<{
  code: string;
  symbol: string;
  nameZh: string;
  fallbackRmb: number;
  popular?: boolean;
}> = [
  { code: 'USD', symbol: '$', nameZh: '美元', fallbackRmb: 7.2, popular: true },
  { code: 'CNY', symbol: '¥', nameZh: '人民币', fallbackRmb: 1, popular: true },
  { code: 'EUR', symbol: '€', nameZh: '欧元', fallbackRmb: 7.8, popular: true },
  { code: 'JPY', symbol: '¥', nameZh: '日元', fallbackRmb: 0.048, popular: true },
  { code: 'GBP', symbol: '£', nameZh: '英镑', fallbackRmb: 9.1, popular: true },
  { code: 'HKD', symbol: 'HK$', nameZh: '港币', fallbackRmb: 0.92, popular: true },
  { code: 'AUD', symbol: 'A$', nameZh: '澳元', fallbackRmb: 4.7, popular: true },
  { code: 'CAD', symbol: 'C$', nameZh: '加元', fallbackRmb: 5.2, popular: true },
  { code: 'SGD', symbol: 'S$', nameZh: '新加坡元', fallbackRmb: 5.35, popular: true },
  { code: 'AED', symbol: 'AED ', nameZh: '阿联酋迪拉姆', fallbackRmb: 1.96, popular: true },
  { code: 'SAR', symbol: 'SAR ', nameZh: '沙特里亚尔', fallbackRmb: 1.92, popular: true },
  { code: 'KRW', symbol: '₩', nameZh: '韩元', fallbackRmb: 0.0052, popular: true },
  { code: 'RUB', symbol: '₽', nameZh: '俄罗斯卢布', fallbackRmb: 0.075, popular: true },
  { code: 'THB', symbol: '฿', nameZh: '泰铢', fallbackRmb: 0.2, popular: true },
  { code: 'MYR', symbol: 'RM', nameZh: '马来西亚林吉特', fallbackRmb: 1.6, popular: true },
  { code: 'VND', symbol: '₫', nameZh: '越南盾', fallbackRmb: 0.00028, popular: true },
  { code: 'IDR', symbol: 'Rp', nameZh: '印尼盾', fallbackRmb: 0.00045 },
  { code: 'PHP', symbol: '₱', nameZh: '菲律宾比索', fallbackRmb: 0.125 },
  { code: 'INR', symbol: '₹', nameZh: '印度卢比', fallbackRmb: 0.085 },
  { code: 'TWD', symbol: 'NT$', nameZh: '新台币', fallbackRmb: 0.22 },
  { code: 'CHF', symbol: 'CHF ', nameZh: '瑞士法郎', fallbackRmb: 8.1 },
  { code: 'NZD', symbol: 'NZ$', nameZh: '新西兰元', fallbackRmb: 4.3 },
  { code: 'BRL', symbol: 'R$', nameZh: '巴西雷亚尔', fallbackRmb: 1.25 },
  { code: 'MXN', symbol: 'MX$', nameZh: '墨西哥比索', fallbackRmb: 0.36 },
  { code: 'ZAR', symbol: 'R', nameZh: '南非兰特', fallbackRmb: 0.39 },
  { code: 'TRY', symbol: '₺', nameZh: '土耳其里拉', fallbackRmb: 0.2 },
  { code: 'PLN', symbol: 'zł', nameZh: '波兰兹罗提', fallbackRmb: 1.78 },
  { code: 'SEK', symbol: 'kr', nameZh: '瑞典克朗', fallbackRmb: 0.67 },
  { code: 'NOK', symbol: 'kr', nameZh: '挪威克朗', fallbackRmb: 0.66 },
  { code: 'DKK', symbol: 'kr', nameZh: '丹麦克朗', fallbackRmb: 1.04 },
  { code: 'KWD', symbol: 'KD ', nameZh: '科威特第纳尔', fallbackRmb: 23.4 },
  { code: 'QAR', symbol: 'QR ', nameZh: '卡塔尔里亚尔', fallbackRmb: 1.97 },
  { code: 'EGP', symbol: 'E£', nameZh: '埃及镑', fallbackRmb: 0.145 },
  { code: 'CLP', symbol: 'CLP$', nameZh: '智利比索', fallbackRmb: 0.0075 },
  { code: 'COP', symbol: 'COP$', nameZh: '哥伦比亚比索', fallbackRmb: 0.0017 },
  { code: 'NGN', symbol: '₦', nameZh: '尼日利亚奈拉', fallbackRmb: 0.0046 },
];

const KNOWN_MAP = new Map(KNOWN_CURRENCIES.map((c) => [c.code, c]));
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

let cachedSnapshot: ExchangeRateSnapshot | null = null;
let cachedAtMs = 0;

function roundRate(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 1;
  if (val >= 1) return Number(val.toFixed(4));
  if (val >= 0.01) return Number(val.toFixed(4));
  return Number(val.toFixed(6));
}

function buildSnapshot(
  rawRatesFromCny: Record<string, number>,
  provider: string,
  updatedAt: string,
  isFallback: boolean
): ExchangeRateSnapshot {
  const ratesToRmb: Record<string, number> = { CNY: 1 };
  const currencies: LiveCurrencyItem[] = [];
  const added = new Set<string>();

  const pushCurrency = (code: string, rateFromCny: number) => {
    const upper = code.toUpperCase();
    if (added.has(upper) || !Number.isFinite(rateFromCny) || rateFromCny <= 0) return;
    added.add(upper);
    const meta = KNOWN_MAP.get(upper);
    const rmbPerUnit = upper === 'CNY' ? 1 : roundRate(1 / rateFromCny);
    ratesToRmb[upper] = rmbPerUnit;
    currencies.push({
      code: upper,
      symbol: meta?.symbol || `${upper} `,
      nameZh: meta?.nameZh || upper,
      rmbPerUnit,
      rateFromCny: roundRate(rateFromCny),
      popular: Boolean(meta?.popular),
    });
  };

  // Popular & known currencies first in a natural trade order
  for (const meta of KNOWN_CURRENCIES) {
    const liveRate = rawRatesFromCny[meta.code];
    if (liveRate && liveRate > 0) {
      pushCurrency(meta.code, liveRate);
    } else {
      pushCurrency(meta.code, 1 / meta.fallbackRmb);
    }
  }

  // Append all remaining world currencies returned by the free API (sorted alphabetically)
  const extraCodes = Object.keys(rawRatesFromCny)
    .filter((c) => !added.has(c.toUpperCase()))
    .sort();
  for (const code of extraCodes) {
    pushCurrency(code, rawRatesFromCny[code]);
  }

  return {
    base: 'CNY',
    provider,
    updatedAt,
    fetchedAt: new Date().toISOString(),
    isFallback,
    ratesToRmb,
    currencies,
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveExchangeRates(forceRefresh = false): Promise<ExchangeRateSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  // Primary free no-key API: ExchangeRate-API Open Access (160+ currencies)
  try {
    const data = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/CNY', 8000);
    if (data?.result === 'success' && data.rates && typeof data.rates === 'object') {
      const snap = buildSnapshot(
        data.rates,
        'ExchangeRate-API (免费实时汇率)',
        data.time_last_update_utc || new Date().toISOString(),
        false
      );
      cachedSnapshot = snap;
      cachedAtMs = now;
      return snap;
    }
  } catch {
    // try backup free API
  }

  // Backup free no-key API: Frankfurter (European Central Bank rates)
  try {
    const data = await fetchJsonWithTimeout('https://api.frankfurter.app/latest?from=CNY', 8000);
    if (data?.rates && typeof data.rates === 'object') {
      const rates = { CNY: 1, ...data.rates };
      const snap = buildSnapshot(
        rates,
        'Frankfurter / ECB (免费实时汇率)',
        data.date || new Date().toISOString(),
        false
      );
      cachedSnapshot = snap;
      cachedAtMs = now;
      return snap;
    }
  } catch {
    // fallback to cached or static defaults
  }

  if (cachedSnapshot) {
    return cachedSnapshot;
  }

  const fallbackRates: Record<string, number> = {};
  for (const c of KNOWN_CURRENCIES) {
    fallbackRates[c.code] = 1 / c.fallbackRmb;
  }
  return buildSnapshot(fallbackRates, '离线默认参考汇率', new Date().toISOString(), true);
}

module.exports = {
  getLiveExchangeRates,
};

export {};
