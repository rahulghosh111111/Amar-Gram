// src/hooks/useStoreConfig.ts
// Store settings (shipping, tax, whether online payment is available) come
// from the backend's GET /api/config, so they are defined in one place only
// (backend/.env). The server always recalculates the real totals at checkout;
// these values are only used to show the customer what to expect.

import { useEffect, useState } from 'react';

export interface StoreConfig {
  currency:         'INR';
  shippingFreeFrom: number;
  shippingFee:      number;
  taxRate:          number;
  onlinePayments:   boolean;
  razorpayKeyId:    string | null;
  googleSignIn:     boolean;         // "Continue with Google" is set up
  googleStartUrl:   string | null;
  deliveryCheck:    boolean;         // the 40 km check is on (nursery location set)
  deliveryRadiusKm: number;
  whatsappNumber:   string | null;   // digits with country code
}

export const DEFAULT_STORE_CONFIG: StoreConfig = {
  currency: 'INR', shippingFreeFrom: 999, shippingFee: 99, taxRate: 0,
  onlinePayments: false, razorpayKeyId: null,
  googleSignIn: false, googleStartUrl: null, deliveryCheck: false, deliveryRadiusKm: 40, whatsappNumber: null,
};

let cached: Promise<StoreConfig> | null = null;

function fetchConfig(): Promise<StoreConfig> {
  cached ??= fetch('/api/config')
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((c: Partial<StoreConfig>) => ({ ...DEFAULT_STORE_CONFIG, ...c }))
    .catch(() => { cached = null; return DEFAULT_STORE_CONFIG; });
  return cached;
}

export function useStoreConfig(): StoreConfig & { loaded: boolean } {
  const [config, setConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchConfig().then(c => { if (alive) { setConfig(c); setLoaded(true); } });
    return () => { alive = false; };
  }, []);
  return { ...config, loaded };
}

/** Same rules as the server, for display before the order is placed. */
export function estimateTotals(subtotal: number, cfg: StoreConfig) {
  const shipping = subtotal >= cfg.shippingFreeFrom ? 0 : cfg.shippingFee;
  const tax      = Math.round(subtotal * cfg.taxRate * 100) / 100;
  return { shipping, tax, total: Math.round((subtotal + shipping + tax) * 100) / 100 };
}
