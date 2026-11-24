// src/services/api.ts
import axios from 'axios';

// Next.js forwards /api/* to the Express backend (see next.config.mjs),
// so the browser always calls its own origin and the login cookie is sent.
const api = axios.create({
  baseURL: '',   // same-origin: Next.js proxies /api/* to the Express backend (next.config.mjs)
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
});

// ── Request interceptor – attach auth token when available ────
api.interceptors.request.use((config) => {
  // If you add auth later, pull the token from localStorage here:
  // const token = localStorage.getItem('token');
  // if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// ── Response interceptor – unwrap error messages ─────────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.response?.data?.error ??
      error.response?.data?.message ??
      error.message ??
      'An unexpected error occurred';
    return Promise.reject(new Error(message));
  },
);

export default api;
