// src/services/adminService.ts
export interface WeeklyChartPoint { day: string; revenue: number; bidCount: number; }
export interface AdminStats {
  totalSpecies: number; liveAuctions: number; bidsToday: number;
  bidsTodayValue: number; uniqueBidders: number; totalRevenue: number;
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
