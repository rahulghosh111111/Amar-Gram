'use client';

// src/views/HomePage.tsx
// Shop home: hero banner, shop facts, category tiles, then the product grid
// (search, category filter and pages work as before). ?category=<id> opens a
// category directly (used by "Shop by category" links).

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCacti }              from '../hooks/useCacti';
import { useCategories }         from '../hooks/useCategories';
import { useStoreConfig }        from '../hooks/useStoreConfig';
import { useCart }               from '../context/CartContext';
import { CactusCard }            from '../components/cactus/CactusCard';
import type { ProductSort }      from '../services/cactusService';
import { Pagination }            from '../components/ui/Pagination';
import { SkeletonGrid }          from '../components/ui/LoadingSkeleton';
import { EmptyState, NetworkErrorEmpty } from '../components/ui/EmptyState';
import { categoryEmoji }         from '../utils/categoryEmoji';
import { cn }                    from '../utils/cn';

const PAGE_SIZE = 24;

const HIGHLIGHTS = [
  'Fresh fruits, vegetables, fish & meat',
  'Rice, dal, oil, spices & daily groceries',
  'Home, personal care & baby products',
  'MFD & expiry date on every pack',
];

const SORTS: { value: ProductSort; label: string }[] = [
  { value: 'category',   label: 'Featured' },
  { value: 'name',       label: 'Name A–Z' },
  { value: 'price-asc',  label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
];

export function HomePage() {
  const router         = useRouter();
  const params         = useSearchParams();
  const { totalItems } = useCart();
  const { categories } = useCategories();
  const config         = useStoreConfig();

  const paramCategory = Number(params?.get('category')) || undefined;
  const [page,       setPage]       = useState(1);
  const [categoryId, setCategoryId] = useState<number | undefined>(paramCategory);
  const [search,     setSearch]     = useState('');
  const [sort,       setSort]       = useState<ProductSort>('category');
  const [allCount,   setAllCount]   = useState<number | null>(null);

  // A "Shop by category" link from another page
  useEffect(() => {
    if (paramCategory === undefined) return;
    setCategoryId(paramCategory); setPage(1); setSearch('');
    setTimeout(() => document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' }), 150);
  }, [paramCategory]);

  const { data, loading, error, refetch } = useCacti({ page, pageSize: PAGE_SIZE, categoryId, search, sort });

  useEffect(() => {
    if (data && categoryId === undefined && !search) setAllCount(data.totalCount);
  }, [data, categoryId, search]);

  const chooseCategory = useCallback((id?: number) => {
    setCategoryId(id);
    setPage(1);
    setSearch('');
  }, []);

  const handleSearchChange = useCallback((val: string) => { setSearch(val); setPage(1); }, []);

  const handlePageChange = useCallback((p: number) => {
    setPage(p);
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const goShop = () => document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  const liveCount = data?.items.filter((c) => c.hasAuction).length ?? 0;

  const STATS = [
    { icon: '🛒', value: allCount != null ? allCount.toLocaleString('en-IN') : '—', label: 'Products' },
    { icon: '🗂️', value: categories.length ? String(categories.length) : '—', label: 'Categories' },
    { icon: '🚚', value: `${config.deliveryRadiusKm} km`,           label: 'Home delivery' },
    { icon: '📅', value: 'MFD',                                      label: '& expiry shown' },
  ];

  return (
    <div className="max-w-7xl mx-auto">

      {/* ══ Hero ══════════════════════════════════════════════ */}
      <section className="relative overflow-hidden rounded-3xl bg-white dark:bg-gray-900 border border-forest-100 dark:border-gray-800 shadow-sm mb-6">
        <div aria-hidden className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-sage dark:bg-forest-950/60" />
        <div aria-hidden className="absolute -bottom-32 -right-20 w-72 h-72 rounded-full bg-mint/70 dark:bg-forest-950/40" />

        <div className="relative grid lg:grid-cols-2 gap-6 items-center px-6 sm:px-10 py-8 sm:py-12">
          <div>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-forest-700 dark:text-forest-200 bg-forest-50 dark:bg-forest-900/60 border border-forest-100 dark:border-forest-800 px-3 py-1.5 rounded-full">
              🧺 Amar Gram · <span lang="bn" className="whitespace-nowrap">আমার গ্রাম</span>
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl xl:text-6xl font-extrabold tracking-tight leading-[1.05] text-gray-900 dark:text-white">
              Fresh from the village,<br />
              <span className="text-forest-600 dark:text-forest-300">to your door.</span>
            </h1>
            <p lang="bn" className="mt-3 text-lg font-semibold text-terracotta-600 dark:text-terracotta-400">
              গ্রামের টাটকা জিনিস, এখন আপনার দরজায়।
            </p>
            <p className="mt-3 text-base text-gray-500 dark:text-gray-400 max-w-md leading-relaxed">
              Everything for your kitchen and home in one place: fresh produce, rice and dal,
              spices, snacks, dairy, cleaning and personal care, delivered to your home.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button onClick={goShop}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-forest-600 hover:bg-forest-700 text-white font-semibold shadow-md shadow-forest-600/20 transition-colors">
                Shop Now <span aria-hidden>→</span>
              </button>
              <button onClick={() => router.push('/categories')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full border-2 border-forest-600 dark:border-forest-400 text-forest-700 dark:text-forest-200 font-semibold hover:bg-forest-50 dark:hover:bg-forest-950 transition-colors">
                🗂️ All Categories
              </button>
            </div>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-4">
              {STATS.map(s => (
                <div key={s.label} className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-xl bg-sage dark:bg-gray-800 flex items-center justify-center text-lg flex-shrink-0">{s.icon}</span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-gray-900 dark:text-white leading-tight whitespace-nowrap">{s.value}</p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-tight">{s.label}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-center gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/amargram-logo.png" alt="Amar Gram – আমার গ্রাম" width={570} height={516}
              className="w-full max-w-[18rem] sm:max-w-[22rem] xl:max-w-[26rem] h-auto drop-shadow-sm" />
            <ul className="hidden sm:flex flex-col gap-2 bg-white/95 dark:bg-gray-900/95 backdrop-blur rounded-2xl shadow-xl border border-forest-100 dark:border-gray-800 px-4 py-3 text-[13px]">
              {HIGHLIGHTS.map(h => (
                <li key={h} className="flex items-center gap-2.5 text-gray-700 dark:text-gray-200">
                  <span className="w-5 h-5 rounded-full bg-forest-600 text-white text-[11px] flex items-center justify-center flex-shrink-0">✓</span>
                  {h}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ══ Category tiles ════════════════════════════════════ */}
      <section className="flex gap-3 overflow-x-auto pb-3 mb-8 -mx-1 px-1 snap-x">
        {[{ id: undefined as number | undefined, name: 'All', nameBn: 'সব' as string | null | undefined }, ...categories].map(cat => {
          const active = categoryId === cat.id;
          return (
            <button key={cat.id ?? 'all'} onClick={() => { chooseCategory(cat.id); goShop(); }}
              className={cn(
                'snap-start flex flex-col items-center justify-start gap-1.5 w-[120px] flex-shrink-0 rounded-2xl border px-2.5 py-3.5 text-center transition-all hover:-translate-y-0.5 hover:shadow-md',
                active ? 'bg-forest-600 border-forest-600 text-white shadow-md'
                       : 'bg-white dark:bg-gray-900 border-forest-100 dark:border-gray-800 text-gray-800 dark:text-gray-200 hover:border-forest-300',
              )}>
              <span className={cn('w-11 h-11 rounded-xl flex items-center justify-center text-2xl flex-shrink-0', active ? 'bg-white/15' : 'bg-sage dark:bg-gray-800')}>
                {cat.id === undefined ? '🛒' : categoryEmoji(cat.name)}
              </span>
              <span className="text-xs font-semibold leading-snug">{cat.name}</span>
              {cat.nameBn && <span lang="bn" className={cn('text-[11px] leading-snug', active ? 'text-white/80' : 'text-gray-500 dark:text-gray-400')}>{cat.nameBn}</span>}
            </button>
          );
        })}
      </section>

      {/* ══ Shop ══════════════════════════════════════════════ */}
      <section id="shop" className="scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white">
              Shop <span className="text-forest-600 dark:text-forest-300">Groceries &amp; Essentials</span>
            </h2>
            {data && !loading && (
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
                {data.totalCount} {data.totalCount === 1 ? 'product' : 'products'} available
                {liveCount > 0 && <span className="ml-2 text-red-500 font-medium">· {liveCount} live auction{liveCount > 1 ? 's' : ''}</span>}
              </p>
            )}
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
          <select value={sort} onChange={(e) => { setSort(e.target.value as ProductSort); setPage(1); }}
            aria-label="Sort products"
            className="px-3 py-2.5 text-sm rounded-full border border-forest-100 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-forest-500 shadow-sm">
            {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <div className="relative flex-1 sm:w-72">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
            </svg>
            <input type="text" value={search} onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search groceries… / বাংলায় খুঁজুন"
              className="w-full pl-10 pr-9 py-2.5 text-sm rounded-full border border-forest-100 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500 shadow-sm" />
            {search && (
              <button onClick={() => handleSearchChange('')} aria-label="Clear search"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">✕</button>
            )}
          </div>
          </div>
        </div>

        {/* Active filters */}
        {(categoryId !== undefined || search) && !loading && data && (
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            <span className="text-xs text-gray-400">Filtered:</span>
            {categoryId !== undefined && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-forest-50 dark:bg-forest-950 text-forest-700 dark:text-forest-300 text-xs font-medium rounded-full border border-forest-100 dark:border-forest-800">
                {categories.find(c => c.id === categoryId)?.name ?? 'Category'}
                <button onClick={() => chooseCategory(undefined)} className="hover:text-red-500 transition-colors" aria-label="Clear category">✕</button>
              </span>
            )}
            {search && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-forest-50 dark:bg-forest-950 text-forest-700 dark:text-forest-300 text-xs font-medium rounded-full border border-forest-100 dark:border-forest-800">
                &quot;{search}&quot;
                <button onClick={() => handleSearchChange('')} className="hover:text-red-500 transition-colors" aria-label="Clear search">✕</button>
              </span>
            )}
            <span className="text-xs text-gray-400">— {data.totalCount} result{data.totalCount !== 1 ? 's' : ''}</span>
          </div>
        )}

        {error && !loading && <NetworkErrorEmpty onRetry={refetch} />}
        {loading && <SkeletonGrid count={PAGE_SIZE} />}

        {!loading && !error && data?.items.length === 0 && (
          <EmptyState
            icon="🧺"
            title={search ? 'No results found' : 'Nothing in this category yet'}
            description={search ? `Nothing matched "${search}". Try a different search or clear the filter.` : 'Nothing here yet — check back soon!'}
            action={search || categoryId !== undefined
              ? { label: 'Clear filters', onClick: () => { setCategoryId(undefined); setSearch(''); setPage(1); } }
              : { label: 'Refresh', onClick: refetch }}
          />
        )}

        {!loading && !error && data && data.items.length > 0 && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
              {data.items.map((cactus) => <CactusCard key={cactus.id} cactus={cactus} />)}
            </div>
            <Pagination currentPage={data.page} totalPages={data.totalPages} totalCount={data.totalCount}
              pageSize={PAGE_SIZE} onPageChange={handlePageChange} />
          </>
        )}
      </section>

      {/* ── Floating cart bar ── */}
      {totalItems > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 px-5 py-3 rounded-2xl shadow-2xl border border-gray-800 dark:border-gray-200">
            <span className="text-lg">🛒</span>
            <span className="text-sm font-medium">{totalItems} item{totalItems !== 1 ? 's' : ''} in cart</span>
            <button onClick={() => router.push('/my-cart')}
              className="ml-1 px-3 py-1.5 bg-forest-600 hover:bg-forest-700 text-white rounded-lg text-xs font-semibold transition-colors">
              View Cart →
            </button>
            <button onClick={() => router.push('/checkout')}
              className="px-3 py-1.5 bg-white/10 dark:bg-gray-900/10 hover:bg-white/20 border border-white/20 dark:border-gray-900/20 text-white dark:text-gray-900 rounded-lg text-xs font-semibold transition-colors">
              Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
