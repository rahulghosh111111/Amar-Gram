'use client';

// src/context/LiveContext.tsx
// One live connection (Server-Sent Events, GET /api/events) per signed-in
// browser tab. When an order changes the server sends an "order" event to
// its customer, the admins and the delivery person; pages that show that
// order subscribe with useOrderEvents() and reload it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';

export interface OrderEvent { orderId: number; status: string | null }
type Listener = (e: OrderEvent) => void;

interface LiveValue { subscribe: (fn: Listener) => () => void; connected: boolean }
const LiveContext = createContext<LiveValue>({ subscribe: () => () => {}, connected: false });

export function LiveProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const listeners = useRef(new Set<Listener>());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events', { withCredentials: true });
    es.addEventListener('hello', () => setConnected(true));
    es.addEventListener('order', (msg) => {
      try {
        const data = JSON.parse((msg as MessageEvent).data) as OrderEvent;
        listeners.current.forEach(fn => fn(data));
      } catch { /* ignore malformed events */ }
    });
    es.onerror = () => setConnected(false);   // the browser reconnects by itself
    return () => { es.close(); setConnected(false); };
  }, [user?.id]);

  const subscribe = useCallback((fn: Listener) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);
  const value = useMemo(() => ({ subscribe, connected }), [subscribe, connected]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/**
 * Run `onChange` whenever an order changes (optionally only `orderId`).
 * Also re-runs every `fallbackMs` as a safety net in case the live
 * connection is blocked by a proxy.
 */
export function useOrderEvents(onChange: (e?: OrderEvent) => void, { orderId, fallbackMs = 30_000 }: { orderId?: number; fallbackMs?: number } = {}) {
  const { subscribe } = useContext(LiveContext);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    const off = subscribe(e => { if (orderId == null || e.orderId === orderId) cb.current(e); });
    const timer = fallbackMs > 0 ? setInterval(() => { if (document.visibilityState === 'visible') cb.current(); }, fallbackMs) : null;
    return () => { off(); if (timer) clearInterval(timer); };
  }, [subscribe, orderId, fallbackMs]);
}

export const useLive = () => useContext(LiveContext);
