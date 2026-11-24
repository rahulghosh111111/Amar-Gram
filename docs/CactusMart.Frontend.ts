// =============================================================
//  CactusMart — React Frontend
//  Full project structure with key implementation files
// =============================================================

/*
PROJECT STRUCTURE
─────────────────
cactusmart-frontend/
├── public/
│   └── index.html
├── src/
│   ├── index.tsx
│   ├── App.tsx
│   ├── layouts/
│   │   └── MainLayout.tsx
│   ├── components/
│   │   ├── ui/
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Badge.tsx
│   │   │   ├── Pagination.tsx
│   │   │   ├── LoadingSkeleton.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   └── Toast.tsx
│   │   ├── sidebar/
│   │   │   └── Sidebar.tsx
│   │   ├── header/
│   │   │   └── Header.tsx
│   │   ├── cactus/
│   │   │   ├── CactusCard.tsx
│   │   │   ├── CactusGallery.tsx
│   │   │   └── CactusFilters.tsx
│   │   └── auction/
│   │       ├── AuctionPanel.tsx
│   │       ├── BidSelect.tsx
│   │       └── BidHistory.tsx
│   ├── pages/
│   │   ├── HomePage.tsx
│   │   ├── CactusDetailPage.tsx
│   │   ├── CategoriesPage.tsx
│   │   ├── AuctionsPage.tsx
│   │   ├── MyBidsPage.tsx
│   │   └── AdminPage.tsx
│   ├── services/
│   │   ├── api.ts
│   │   ├── cactusService.ts
│   │   ├── categoryService.ts
│   │   └── auctionService.ts
│   ├── hooks/
│   │   ├── useCacti.ts
│   │   ├── useAuction.ts
│   │   └── useTheme.ts
│   ├── context/
│   │   └── ThemeContext.tsx
│   └── types/
│       └── index.ts
├── tailwind.config.ts
└── package.json
*/

// ─────────────────────────────────────────────────────────
//  FILE: tailwind.config.ts
// ─────────────────────────────────────────────────────────
export default {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans:    ['DM Sans', 'sans-serif'],
        display: ['DM Serif Display', 'serif'],
      },
      colors: {
        cactus: {
          50:  '#f0f9ee',
          100: '#ddf0da',
          200: '#bce1b6',
          300: '#8dcc84',
          400: '#5fb054',
          500: '#3d9133',
          600: '#2d7425',
          700: '#265c20',
          800: '#22491d',
          900: '#1d3d1a',
        },
        gold: {
          400: '#d4a847',
          500: '#c8a84b',
          600: '#b8961e',
        },
      },
      borderRadius: { xl: '16px' },
    },
  },
  plugins: [],
};


// ─────────────────────────────────────────────────────────
//  FILE: src/types/index.ts
// ─────────────────────────────────────────────────────────
export interface Category {
  id:          number;
  name:        string;
  description: string | null;
}

export interface MediaItem {
  id:        number;
  type:      'Image' | 'Video';
  url:       string;
  sortOrder: number;
}

export interface AuctionInfo {
  id:           number;
  cactusId:     number;
  startPrice:   number;
  currentPrice: number;
  bidIncrement: number;
  endsAt:       string;
  isActive:     boolean;
  totalBids:    number;
}

export interface CactusListItem {
  id:           number;
  name:         string;
  description:  string | null;
  categoryName: string;
  basePrice:    number;
  hasAuction:   boolean;
  thumbnailUrl: string | null;
}

export interface CactusDetail {
  id:           number;
  name:         string;
  description:  string | null;
  categoryId:   number;
  categoryName: string;
  basePrice:    number;
  createdAt:    string;
  media:        MediaItem[];
  auction:      AuctionInfo | null;
}

export interface BidHistory {
  id:       number;
  username: string;
  amount:   number;
  placedAt: string;
}

export interface PagedResult<T> {
  items:      T[];
  totalCount: number;
  page:       number;
  pageSize:   number;
  totalPages: number;
}

export interface PlaceBidPayload {
  cactusId: number;
  userId:   string;
  amount:   number;
}


// ─────────────────────────────────────────────────────────
//  FILE: src/services/api.ts
// ─────────────────────────────────────────────────────────
import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL ?? 'https://localhost:7001',
  headers: { 'Content-Type': 'application/json' },
  timeout: 10_000,
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const message = err.response?.data?.message ?? err.message ?? 'Unknown error';
    return Promise.reject(new Error(message));
  },
);

export default api;


// ─────────────────────────────────────────────────────────
//  FILE: src/services/cactusService.ts
// ─────────────────────────────────────────────────────────
import api from './api';
import type { CactusListItem, CactusDetail, PagedResult } from '../types';

export const cactusService = {
  getAll: (page = 1, pageSize = 12, categoryId?: number) =>
    api.get<PagedResult<CactusListItem>>('/cactus', {
      params: { page, pageSize, ...(categoryId ? { categoryId } : {}) },
    }).then((r) => r.data),

  getById: (id: number) =>
    api.get<CactusDetail>(`/cactus/${id}`).then((r) => r.data),

  create: (payload: { name: string; description?: string; categoryId: number; basePrice: number }) =>
    api.post<CactusDetail>('/cactus', payload).then((r) => r.data),

  update: (id: number, payload: { name: string; description?: string; categoryId: number; basePrice: number }) =>
    api.put<CactusDetail>(`/cactus/${id}`, payload).then((r) => r.data),

  delete: (id: number) => api.delete(`/cactus/${id}`),
};


// ─────────────────────────────────────────────────────────
//  FILE: src/services/auctionService.ts
// ─────────────────────────────────────────────────────────
import api from './api';
import type { AuctionInfo, BidHistory, PlaceBidPayload } from '../types';

export const auctionService = {
  getForCactus: (cactusId: number) =>
    api.get<AuctionInfo>(`/auction/${cactusId}`).then((r) => r.data),

  placeBid: (payload: PlaceBidPayload) =>
    api.post<BidHistory>('/auction/bid', payload).then((r) => r.data),

  getHistory: (cactusId: number) =>
    api.get<BidHistory[]>(`/auction/history/${cactusId}`).then((r) => r.data),
};


// ─────────────────────────────────────────────────────────
//  FILE: src/context/ThemeContext.tsx
// ─────────────────────────────────────────────────────────
import { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme:       Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light', toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() =>
    (localStorage.getItem('theme') as Theme) ?? 'light');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);


// ─────────────────────────────────────────────────────────
//  FILE: src/hooks/useCacti.ts
// ─────────────────────────────────────────────────────────
import { useEffect, useState, useCallback } from 'react';
import { cactusService } from '../services/cactusService';
import type { CactusListItem, PagedResult } from '../types';

export function useCacti(page: number, pageSize: number, categoryId?: number) {
  const [data,    setData]    = useState<PagedResult<CactusListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await cactusService.getAll(page, pageSize, categoryId);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cacti.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, categoryId]);

  useEffect(() => { load(); }, [load]);
  return { data, loading, error, refetch: load };
}


// ─────────────────────────────────────────────────────────
//  FILE: src/hooks/useAuction.ts
// ─────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from 'react';
import { auctionService } from '../services/auctionService';
import type { AuctionInfo, BidHistory, PlaceBidPayload } from '../types';

export function useAuction(cactusId: number) {
  const [auction,  setAuction]  = useState<AuctionInfo | null>(null);
  const [history,  setHistory]  = useState<BidHistory[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [bidding,  setBidding]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, h] = await Promise.all([
        auctionService.getForCactus(cactusId),
        auctionService.getHistory(cactusId),
      ]);
      setAuction(a);
      setHistory(h);
    } catch {
      setAuction(null);
    } finally {
      setLoading(false);
    }
  }, [cactusId]);

  useEffect(() => { load(); }, [load]);

  const placeBid = async (payload: PlaceBidPayload): Promise<boolean> => {
    setBidding(true);
    setError(null);
    try {
      const newBid = await auctionService.placeBid(payload);
      setHistory((prev) => [newBid, ...prev]);
      setAuction((prev) =>
        prev ? { ...prev, currentPrice: payload.amount, totalBids: prev.totalBids + 1 } : prev);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place bid.');
      return false;
    } finally {
      setBidding(false);
    }
  };

  return { auction, history, loading, bidding, error, placeBid };
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/Button.tsx
// ─────────────────────────────────────────────────────────
import { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:  Variant;
  size?:     Size;
  loading?:  boolean;
  children:  ReactNode;
}

const variantClasses: Record<Variant, string> = {
  primary:   'bg-cactus-600 hover:bg-cactus-700 text-white border-transparent',
  secondary: 'bg-transparent hover:bg-cactus-50 dark:hover:bg-cactus-900 text-cactus-600 border-cactus-600',
  danger:    'bg-red-600 hover:bg-red-700 text-white border-transparent',
  ghost:     'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border-transparent',
};

const sizeClasses: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2   text-sm',
  lg: 'px-6 py-3   text-base',
};

export function Button({ variant = 'primary', size = 'md', loading, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 border rounded-lg font-medium',
        'transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-cactus-500 focus:ring-offset-2',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
    >
      {loading && <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />}
      {children}
    </button>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/Card.tsx
// ─────────────────────────────────────────────────────────
import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface CardProps {
  children:   ReactNode;
  className?: string;
  hoverable?: boolean;
  onClick?:   () => void;
}

export function Card({ children, className, hoverable, onClick }: CardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl',
        hoverable && 'cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:shadow-lg',
        className,
      )}
    >
      {children}
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/Input.tsx
// ─────────────────────────────────────────────────────────
import { InputHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?:   string;
  error?:   string;
}

export function Input({ label, error, className, ...rest }: InputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>}
      <input
        {...rest}
        className={cn(
          'w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-900',
          'text-gray-900 dark:text-gray-100 placeholder:text-gray-400',
          'border-gray-200 dark:border-gray-700 focus:outline-none focus:ring-2 focus:ring-cactus-500',
          'transition-colors duration-200',
          error && 'border-red-500 focus:ring-red-400',
          className,
        )}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/Pagination.tsx
// ─────────────────────────────────────────────────────────
import { Button } from './Button';

interface PaginationProps {
  currentPage: number;
  totalPages:  number;
  onPageChange: (page: number) => void;
}

export function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null;

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="flex items-center justify-center gap-2 mt-8">
      <Button variant="ghost" size="sm" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)}>
        ‹
      </Button>
      {pages.map((p) => (
        <Button
          key={p}
          size="sm"
          variant={p === currentPage ? 'primary' : 'ghost'}
          onClick={() => onPageChange(p)}
        >
          {p}
        </Button>
      ))}
      <Button variant="ghost" size="sm" disabled={currentPage === totalPages} onClick={() => onPageChange(currentPage + 1)}>
        ›
      </Button>
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/LoadingSkeleton.tsx
// ─────────────────────────────────────────────────────────
export function CactusCardSkeleton() {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div className="h-48 bg-gray-100 dark:bg-gray-800 animate-pulse" />
      <div className="p-4 space-y-3">
        <div className="h-3 w-16 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
        <div className="h-5 w-3/4 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
        <div className="h-3 w-full bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
        <div className="h-3 w-2/3 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
        <div className="flex justify-between pt-2">
          <div className="h-6 w-16 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
          <div className="h-8 w-20 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
      {Array.from({ length: count }).map((_, i) => <CactusCardSkeleton key={i} />)}
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/ui/EmptyState.tsx
// ─────────────────────────────────────────────────────────
import { ReactNode } from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  icon:        ReactNode;
  title:       string;
  description: string;
  action?:     { label: string; onClick: () => void };
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="text-5xl mb-4 opacity-40">{icon}</div>
      <h3 className="font-display text-xl text-gray-700 dark:text-gray-300 mb-2">{title}</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xs leading-relaxed mb-6">{description}</p>
      {action && <Button onClick={action.onClick}>{action.label}</Button>}
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/cactus/CactusCard.tsx
// ─────────────────────────────────────────────────────────
import { useNavigate } from 'react-router-dom';
import { CactusListItem } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface CactusCardProps { cactus: CactusListItem }

export function CactusCard({ cactus }: CactusCardProps) {
  const navigate = useNavigate();
  const goToDetail = () => navigate(`/cactus/${cactus.id}`);

  return (
    <Card hoverable onClick={goToDetail}>
      <div className="relative h-48 bg-green-50 dark:bg-green-950 overflow-hidden rounded-t-xl flex items-center justify-center">
        {cactus.thumbnailUrl
          ? <img src={cactus.thumbnailUrl} alt={cactus.name} className="w-full h-full object-cover" />
          : <span className="text-6xl select-none">🌵</span>
        }
        <div className="absolute top-3 left-3">
          <Badge variant="gold">{cactus.categoryName}</Badge>
        </div>
        {cactus.hasAuction && (
          <div className="absolute top-3 right-3">
            <Badge variant="danger" pulse>Live Bid</Badge>
          </div>
        )}
      </div>

      <div className="p-4">
        <p className="text-[11px] font-medium text-cactus-600 dark:text-cactus-400 uppercase tracking-wider mb-1">
          {cactus.categoryName}
        </p>
        <h3 className="font-display text-lg text-gray-900 dark:text-white mb-1.5">{cactus.name}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2 leading-relaxed mb-4">
          {cactus.description}
        </p>
        <div className="flex items-center justify-between border-t border-gray-100 dark:border-gray-800 pt-3">
          <div>
            <span className="text-[11px] text-gray-400 block">from</span>
            <span className="text-lg font-medium">${cactus.basePrice.toFixed(2)}</span>
          </div>
          <Button size="sm" variant={cactus.hasAuction ? 'primary' : 'secondary'} onClick={goToDetail}>
            {cactus.hasAuction ? 'Bid Now' : 'View'}
          </Button>
        </div>
      </div>
    </Card>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/components/auction/AuctionPanel.tsx
// ─────────────────────────────────────────────────────────
import { useState } from 'react';
import { useAuction } from '../../hooks/useAuction';
import { Button } from '../ui/Button';
import { BidHistory } from './BidHistory';
import { Countdown } from './Countdown';

interface AuctionPanelProps { cactusId: number; userId: string }

export function AuctionPanel({ cactusId, userId }: AuctionPanelProps) {
  const { auction, history, loading, bidding, error, placeBid } = useAuction(cactusId);
  const [selectedAmount, setSelectedAmount] = useState<number>(0);
  const [success, setSuccess] = useState(false);

  if (loading) return <div className="h-40 bg-gray-50 dark:bg-gray-800 rounded-xl animate-pulse" />;
  if (!auction) return null;

  const increment = auction.bidIncrement;
  const options   = Array.from({ length: 8 }, (_, i) =>
    parseFloat((auction.currentPrice + increment * (i + 1)).toFixed(2)));

  if (selectedAmount === 0) setSelectedAmount(options[0]);

  const handleBid = async () => {
    const ok = await placeBid({ cactusId, userId, amount: selectedAmount });
    if (ok) { setSuccess(true); setTimeout(() => setSuccess(false), 4000); }
  };

  return (
    <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-widest mb-4">🔨 Live Auction</p>

      <div className="grid grid-cols-2 gap-3 mb-4">
        {[
          { label: 'Starting Price',  value: `$${auction.startPrice.toFixed(2)}` },
          { label: 'Current Bid',     value: `$${auction.currentPrice.toFixed(2)}`, highlight: true },
        ].map(({ label, value, highlight }) => (
          <div key={label} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
            <p className="text-xs text-gray-400 mb-1">{label}</p>
            <p className={`text-xl font-medium ${highlight ? 'text-red-500' : ''}`}>{value}</p>
          </div>
        ))}
      </div>

      <Countdown endsAt={auction.endsAt} />

      <div className="flex flex-col gap-3 mt-4">
        <select
          className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-700 rounded-lg
                     bg-white dark:bg-gray-900 text-sm focus:ring-2 focus:ring-cactus-500 focus:outline-none"
          value={selectedAmount}
          onChange={(e) => setSelectedAmount(parseFloat(e.target.value))}
        >
          {options.map((v, i) => (
            <option key={v} value={v}>${v.toFixed(2)}{i === 0 ? ' (minimum)' : ''}</option>
          ))}
        </select>

        <Button variant="danger" onClick={handleBid} loading={bidding} className="w-full py-3">
          Place Bid of ${selectedAmount.toFixed(2)}
        </Button>

        {success && (
          <div className="text-center text-sm text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950 rounded-lg py-2">
            ✓ Bid placed! You are now the highest bidder.
          </div>
        )}
        {error && (
          <div className="text-center text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 rounded-lg py-2">
            {error}
          </div>
        )}
      </div>

      <BidHistory bids={history} />
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/pages/HomePage.tsx
// ─────────────────────────────────────────────────────────
import { useState } from 'react';
import { CactusCard } from '../components/cactus/CactusCard';
import { CactusFilters } from '../components/cactus/CactusFilters';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination } from '../components/ui/Pagination';
import { SkeletonGrid } from '../components/ui/LoadingSkeleton';
import { useCacti } from '../hooks/useCacti';

export function HomePage() {
  const [page,       setPage]       = useState(1);
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const { data, loading, error } = useCacti(page, 12, categoryId);

  const handleCategoryChange = (id?: number) => {
    setCategoryId(id);
    setPage(1);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl">Our Collection</h2>
        <CactusFilters onCategoryChange={handleCategoryChange} selectedCategoryId={categoryId} />
      </div>

      {loading && <SkeletonGrid />}
      {error   && <div className="text-center text-red-500 py-10">{error}</div>}

      {!loading && !error && (
        <>
          {data?.items.length === 0
            ? <EmptyState icon="🏜️" title="No cacti found" description="Try a different category or check back soon." />
            : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {data!.items.map((c) => <CactusCard key={c.id} cactus={c} />)}
              </div>
          }
          <Pagination
            currentPage={data?.page ?? 1}
            totalPages={data?.totalPages ?? 1}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}


// ─────────────────────────────────────────────────────────
//  FILE: src/layouts/MainLayout.tsx
// ─────────────────────────────────────────────────────────
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/sidebar/Sidebar';
import { Header } from '../components/header/Header';
import { useTheme } from '../context/ThemeContext';

export function MainLayout() {
  const [sidebarOpen,      setSidebarOpen]      = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { theme, toggleTheme } = useTheme();

  return (
    <div className={`flex min-h-screen bg-stone-50 dark:bg-gray-950 ${theme === 'dark' ? 'dark' : ''}`}>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={sidebarOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onClose={() => setSidebarOpen(false)}
      />

      <div className={`flex flex-col flex-1 transition-all duration-300 ${
        sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-60'
      }`}>
        <Header
          onMenuClick={() => setSidebarOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 p-6 overflow-y-auto">
          <Outlet />
        </main>
        <footer className="border-t border-gray-200 dark:border-gray-800 px-6 py-4 flex items-center justify-between text-sm text-gray-400">
          <span className="font-display text-base text-gray-700 dark:text-gray-300">🌵 CactusMart</span>
          <div className="flex gap-4">
            {['About','FAQ','Shipping','Contact','Privacy'].map((l) => (
              <a key={l} className="hover:text-cactus-600 transition-colors cursor-pointer">{l}</a>
            ))}
          </div>
          <span>© 2025 CactusMart</span>
        </footer>
      </div>
    </div>
  );
}
