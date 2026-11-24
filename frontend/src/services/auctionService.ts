// src/services/auctionService.ts
import api from './api';
import type { AuctionInfo, BidHistory, PlaceBidPayload } from '../types';

export const auctionService = {

  // ── GET /api/auction/:cactusId ────────────────────────────
  getForCactus: (cactusId: number): Promise<AuctionInfo> =>
    api
      .get<AuctionInfo>(`/api/auction/${cactusId}`)
      .then((r) => r.data),

  // ── POST /api/auction/bid ─────────────────────────────────
  placeBid: (payload: PlaceBidPayload): Promise<BidHistory> =>
    api
      .post<BidHistory>('/api/auction/bid', payload)
      .then((r) => r.data),

  // ── GET /api/auction/history/:cactusId ───────────────────
  getHistory: (cactusId: number): Promise<BidHistory[]> =>
    api
      .get<BidHistory[]>(`/api/auction/history/${cactusId}`)
      .then((r) => r.data),
};
