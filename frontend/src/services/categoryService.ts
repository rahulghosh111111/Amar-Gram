// src/services/categoryService.ts
import api from './api';
import type { Category } from '../types';

export const categoryService = {

  // ── GET /api/categories ────────────────────────────────────
  getAll: (): Promise<Category[]> =>
    api.get<Category[]>('/api/categories').then((r) => r.data),

  // ── GET /api/categories/:id ───────────────────────────────
  getById: (id: number): Promise<Category> =>
    api.get<Category>(`/api/categories/${id}`).then((r) => r.data),
};
