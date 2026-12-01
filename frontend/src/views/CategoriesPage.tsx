'use client';

// src/views/CategoriesPage.tsx
// All categories on one page. Each category shows its name (English and
// Bengali) and a row of its products; clicking a product opens its page,
// which lists similar products. "See all" opens the full category list.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { jsonFetch } from '../utils/http';
import { categoryEmoji } from '../utils/categoryEmoji';
import { CactusCard } from '../components/cactus/CactusCard';
import { NetworkErrorEmpty } from '../components/ui/EmptyState';
import type { CactusListItem } from '../types';

interface CategoryRow { id: number; name: string; nameBn: string | null; productCount: number; products: CactusListItem[] }

export function CategoriesPage() {
  const [rows, setRows] = useState<CategoryRow[] | null>(null);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    jsonFetch<CategoryRow[]>('/api/categories/browse?per=10').then(setRows).catch(() => setError(true));
  };
  useEffect(load, []);

  const jump = (id: number) => document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  if (error) return <NetworkErrorEmpty onRetry={load} />;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-4">
        <h1 className="font-display text-3xl text-forest-600 dark:text-white">Categories <span lang="bn" className="text-xl text-gray-500">· বিভাগ</span></h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          {rows ? `${rows.length} categories · ${rows.reduce((n, r) => n + r.productCount, 0).toLocaleString('en-IN')} products. ` : ''}
          Tap a product to see it and similar products.
        </p>
      </div>

      {/* Quick jump to a category */}
      <nav aria-label="Jump to a category" className="sticky top-16 z-20 -mx-6 px-6 py-2 mb-6 bg-mint/95 dark:bg-gray-950/95 backdrop-blur border-b border-forest-100 dark:border-gray-800">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(rows ?? []).map(r => (
            <button key={r.id} onClick={() => jump(r.id)}
              className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-cream dark:bg-gray-900 border border-forest-100 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-forest-400">
              <span aria-hidden>{categoryEmoji(r.name)}</span>{r.name}
            </button>
          ))}
          {!rows && [120, 96, 140, 110, 90].map(w => <div key={w} className="h-8 flex-shrink-0 rounded-full bg-sage dark:bg-gray-800 animate-pulse" style={{ width: w }} />)}
        </div>
      </nav>

      {!rows && (
        <div className="flex flex-col gap-10">
          {[1, 2, 3].map(i => (
            <div key={i}>
              <div className="h-7 w-56 rounded bg-sage dark:bg-gray-800 animate-pulse mb-4" />
              <div className="flex gap-4">{[1, 2, 3, 4].map(j => <div key={j} className="w-52 h-64 flex-shrink-0 rounded-2xl bg-sage dark:bg-gray-800 animate-pulse" />)}</div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-10">
        {(rows ?? []).map(r => (
          <section key={r.id} id={`cat-${r.id}`} className="scroll-mt-32">
            <div className="flex items-end justify-between gap-3 mb-3">
              <h2 className="flex items-center gap-2.5 text-xl sm:text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white">
                <span className="w-10 h-10 rounded-xl bg-cream dark:bg-gray-800 border border-forest-100 dark:border-gray-700 flex items-center justify-center text-xl" aria-hidden>{categoryEmoji(r.name)}</span>
                <span>
                  {r.name}
                  {r.nameBn && <span lang="bn" className="block text-sm font-semibold text-gray-500 dark:text-gray-400">{r.nameBn}</span>}
                </span>
              </h2>
              <Link href={`/home?category=${r.id}`} className="text-sm font-semibold text-forest-600 dark:text-forest-300 hover:underline whitespace-nowrap">
                See all {r.productCount} →
              </Link>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-3 -mx-1 px-1 snap-x">
              {r.products.map(p => (
                <div key={p.id} className="w-44 sm:w-52 flex-shrink-0 snap-start"><CactusCard cactus={p} /></div>
              ))}
              {r.productCount > r.products.length && (
                <Link href={`/home?category=${r.id}`}
                  className="w-36 flex-shrink-0 rounded-2xl border-2 border-dashed border-forest-200 dark:border-gray-700 flex flex-col items-center justify-center gap-1 text-forest-700 dark:text-forest-300 font-semibold text-sm hover:bg-cream dark:hover:bg-gray-900">
                  <span className="text-2xl" aria-hidden>→</span>
                  {r.productCount - r.products.length} more
                </Link>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
