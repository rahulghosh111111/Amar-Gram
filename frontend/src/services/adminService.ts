// src/services/adminService.ts
export interface WeeklyChartPoint { day: string; revenue: number; orders: number; }
export interface AdminStats {
  totalProducts: number; sellerProducts: number;
  ordersToday: number; revenueToday: number;
  sellersApproved: number; sellersPending: number;
  activeAds: number; adIncomeMonth: number;
  weeklyChart: WeeklyChartPoint[];
}
export const adminService = {
  getStats: async (): Promise<AdminStats> => {
    const res = await fetch('/api/admin/stats', { credentials: 'include' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body;
  },
};
