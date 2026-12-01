// src/services/cactusService.ts
// Single source of truth for all cactus API calls.
// Import ONLY from this file in components — never call api directly.

import axios from 'axios';
import type { CactusListItem, CactusDetail, PagedResult } from '../types';

// ── Axios instance ────────────────────────────────────────────
// baseURL is empty → same origin (/api/...). Next.js proxies it to Express (next.config.mjs)
const http = axios.create({
  baseURL: '',
  timeout: 15_000,
});

http.interceptors.response.use(
  (r) => r,
  (e) => {
    const msg =
      e.response?.data?.error ??
      e.response?.data?.message ??
      e.message ??
      'Unexpected error';
    return Promise.reject(new Error(msg));
  },
);

export type ProductSort = 'category' | 'name' | 'price-asc' | 'price-desc' | 'newest';

// ── Service ───────────────────────────────────────────────────
export const cactusService = {

  /**
   * GET /api/cactus
   * Returns a paginated list of products (paid ads first in the default order).
   */
  getAll(
    page        = 1,
    pageSize    = 12,
    categoryId?: number,
    search?:     string,
    sort?:       ProductSort,
  ): Promise<PagedResult<CactusListItem>> {
    const params: Record<string, string | number> = {
      page,
      limit: pageSize,
    };
    if (categoryId)      params.categoryId = categoryId;
    if (search?.trim())  params.search     = search.trim();
    if (sort)            params.sort       = sort;

    return http
      .get<PagedResult<CactusListItem>>('/api/cactus', { params })
      .then((r) => r.data);
  },

  /**
   * GET /api/cactus/:id
   * Returns full product detail including its photos.
   */
  getById(id: number): Promise<CactusDetail> {
    return http
      .get<CactusDetail>(`/api/cactus/${id}`)
      .then((r) => r.data);
  },

  /**
   * POST /api/cactus  (multipart/form-data)
   * Creates a new cactus with optional image uploads.
   */
  create(formData: FormData): Promise<{ id: number; success: boolean }> {
    return http
      .post<{ id: number; success: boolean }>('/api/cactus', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },

  /**
   * PUT /api/cactus/:id  (multipart/form-data)
   * Updates name, description, category, price. Appends new images if provided.
   */
  update(id: number, formData: FormData): Promise<{ message: string }> {
    return http
      .put<{ message: string }>(`/api/cactus/${id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },

  /**
   * DELETE /api/cactus/:id
   * Deletes a product and its photos (archived instead when it is in past orders).
   */
  delete(id: number): Promise<{ message: string }> {
    return http
      .delete<{ message: string }>(`/api/cactus/${id}`)
      .then((r) => r.data);
  },
};
