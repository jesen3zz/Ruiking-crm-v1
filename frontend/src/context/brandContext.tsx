import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import { resolveFileUrl } from '@/request/tradeApi';
import { subscribeTradeRealtime } from '@/realtime/tradeRealtime';
import defaultRuikingLogo from '@/style/images/ruiking-logo.png';

export interface BrandConfig {
  brandLogoText: string;
  companyNameZh: string;
  companyNameEn: string;
  logoUrl: string;
}

const DEFAULT_BRAND: BrandConfig = {
  brandLogoText: 'RUIKING',
  companyNameZh: 'RUIKINGCRM系统',
  companyNameEn: 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD',
  logoUrl: '',
};

interface BrandContextValue {
  brand: BrandConfig;
  logoSrc: string;
  refreshBrand: () => Promise<void>;
}

const BrandContext = createContext<BrandContextValue>({
  brand: DEFAULT_BRAND,
  logoSrc: defaultRuikingLogo,
  refreshBrand: async () => {},
});

export function BrandProvider({ children }: { children: any }) {
  const [brand, setBrand] = useState<BrandConfig>(DEFAULT_BRAND);

  const refreshBrand = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}public/brand`);
      if (res?.data?.success && res.data.result) {
        const next: BrandConfig = {
          ...DEFAULT_BRAND,
          ...res.data.result,
        };
        setBrand(next);
        if (next.companyNameZh) {
          document.title = next.companyNameZh;
        }
      }
    } catch {
      // keep default brand if server unavailable
    }
  }, []);

  useEffect(() => {
    refreshBrand();
    const unsub = subscribeTradeRealtime((event) => {
      if (event.type === 'trade_event' && event.module === 'settings') {
        refreshBrand();
      }
    });
    return unsub;
  }, [refreshBrand]);

  const logoSrc = useMemo(() => {
    if (brand.logoUrl) {
      return resolveFileUrl(brand.logoUrl);
    }
    return defaultRuikingLogo;
  }, [brand.logoUrl]);

  const value = useMemo(
    () => ({ brand, logoSrc, refreshBrand }),
    [brand, logoSrc, refreshBrand]
  );

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export function useBrand() {
  return useContext(BrandContext);
}
