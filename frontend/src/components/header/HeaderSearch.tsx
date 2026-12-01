'use client';

// src/components/header/HeaderSearch.tsx
// The search box in the top bar. While typing it suggests matching products
// (English or Bengali name, or SKU); clicking one opens it. Enter (or
// "See all results") shows every match on the shop page.

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cactusService } from '../../services/cactusService';
import { categoryEmoji } from '../../utils/categoryEmoji';
import { formatPrice } from '../../utils/money';
import { cn } from '../../utils/cn';
import type { CactusListItem } from '../../types';

export function HeaderSearch({ className }: { className?: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CactusListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Suggestions, 250 ms after the last key press
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setTotal(0); return; }
    setLoading(true);
    const t = setTimeout(() => {
      cactusService.getAll(1, 6, undefined, term)
        .then(r => { setResults(r.items); setTotal(r.totalCount); setActive(-1); })
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  // Close when clicking elsewhere
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const showAll = () => {
    const term = q.trim();
    if (!term) return;
    setOpen(false);
    router.push(`/home?search=${encodeURIComponent(term)}`);
  };
  const openProduct = (p: CactusListItem) => { setOpen(false); setQ(''); router.push(`/product/${p.id}`); };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, -1)); }
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0 && results[active]) openProduct(results[active]); else showAll(); }
  };

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <form role="search" onSubmit={e => { e.preventDefault(); showAll(); }}
        className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-lg px-3 py-1.5 text-sm focus-within:border-white/50 focus-within:bg-white/15 transition-colors">
        <svg className="w-4 h-4 text-white/60 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
        </svg>
        <input type="search" value={q} placeholder="Search groceries… / খুঁজুন" aria-label="Search products"
          onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="w-full bg-transparent text-white placeholder:text-white/60 outline-none [&::-webkit-search-cancel-button]:hidden" />
        {q && <button type="button" onClick={() => { setQ(''); setResults([]); }} aria-label="Clear search" className="text-white/60 hover:text-white">✕</button>}
      </form>

      {open && q.trim().length >= 2 && (
        <div className="absolute right-0 mt-2 w-[min(26rem,calc(100vw-2rem))] rounded-xl bg-cream dark:bg-gray-900 border border-forest-100 dark:border-gray-700 shadow-2xl overflow-hidden z-50 text-gray-900 dark:text-gray-100">
          {loading && !results.length ? <p className="px-4 py-3 text-sm text-gray-400">Searching…</p>
            : !results.length ? <p className="px-4 py-3 text-sm text-gray-500">No products match “{q.trim()}”.</p> : (
            <ul role="listbox">
              {results.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === active}>
                  <button type="button" onMouseEnter={() => setActive(i)} onClick={() => openProduct(p)}
                    className={cn('w-full flex items-center gap-3 px-4 py-2.5 text-left', i === active ? 'bg-sage dark:bg-gray-800' : 'hover:bg-sage dark:hover:bg-gray-800')}>
                    <span className="w-9 h-9 rounded-lg bg-sage dark:bg-gray-800 flex items-center justify-center text-lg flex-shrink-0 overflow-hidden">
                      {p.thumbnailUrl ? <img src={p.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : categoryEmoji(p.categoryName, p.name)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{p.name} {p.packSize && <span className="font-normal text-gray-400">· {p.packSize}</span>}</span>
                      <span className="block text-xs text-gray-500 truncate">{p.nameBn ? <span lang="bn">{p.nameBn} · </span> : null}{p.categoryName}</span>
                    </span>
                    <span className="text-sm font-bold text-terracotta-600 dark:text-terracotta-400">{formatPrice(p.basePrice)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {total > 0 && (
            <button type="button" onClick={showAll} className="w-full px-4 py-2.5 text-sm font-semibold text-forest-700 dark:text-forest-300 border-t border-forest-100 dark:border-gray-800 hover:bg-sage dark:hover:bg-gray-800 text-left">
              See all {total} result{total === 1 ? '' : 's'} for “{q.trim()}” →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
