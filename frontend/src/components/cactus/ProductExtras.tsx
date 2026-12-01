'use client';

// src/components/cactus/ProductExtras.tsx
// Shown below a product: similar products (same category), the products
// this browser viewed recently, and all categories.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { CactusDetail, CactusListItem } from '../../types';
import { cactusService } from '../../services/cactusService';
import { useCategories } from '../../hooks/useCategories';
import { categoryEmoji } from '../../utils/categoryEmoji';
import { rememberViewed } from '../../utils/recentlyViewed';
import { CactusCard } from './CactusCard';

function Row({ title, accent, link, items, scroll }: { title: string; accent: string; link?: { href: string; label: string }; items: CactusListItem[]; scroll?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="mt-12">
      <div className="flex items-end justify-between gap-3 mb-4">
        <h2 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white">
          {title} <span className="text-forest-600 dark:text-forest-300">{accent}</span>
        </h2>
        {link && (
          <Link href={link.href} className="text-sm font-semibold text-forest-600 dark:text-forest-300 hover:underline whitespace-nowrap">
            {link.label} →
          </Link>
        )}
      </div>
      {scroll ? (
        <div className="flex gap-4 overflow-x-auto pb-3 -mx-1 px-1 snap-x">
          {items.map(c => <div key={c.id} className="w-44 sm:w-52 flex-shrink-0 snap-start"><CactusCard cactus={c} /></div>)}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {items.map(c => <CactusCard key={c.id} cactus={c} />)}
        </div>
      )}
    </section>
  );
}

export function ProductExtras({ product }: { product: CactusDetail }) {
  const { categories } = useCategories();
  const [related, setRelated] = useState<CactusListItem[]>([]);
  const [recent, setRecent] = useState<CactusListItem[]>([]);

  useEffect(() => {
    let alive = true;
    cactusService.getAll(1, 13, product.categoryId)
      .then(r => { if (alive) setRelated(r.items.filter(c => c.id !== product.id).slice(0, 12)); })
      .catch(() => setRelated([]));
    setRecent(rememberViewed(product).filter(c => c.id !== product.id).slice(0, 4));
    return () => { alive = false; };
  }, [product.id, product.categoryId]);

  return (
    <div className="border-t border-forest-100 dark:border-gray-800 mt-12">
      <Row title="Similar" accent="Products" items={related} scroll
        link={{ href: `/home?category=${product.categoryId}`, label: `All ${product.categoryName}` }} />
      <Row title="Recently" accent="Viewed" items={recent} />

      {categories.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white mb-4">
            Shop by <span className="text-forest-600 dark:text-forest-300">Category</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {categories.map(cat => (
              <Link key={cat.id} href={`/home?category=${cat.id}#shop`}
                className={`group flex items-center gap-3 rounded-2xl border px-4 py-3.5 transition-all hover:-translate-y-0.5 hover:shadow-md ${
                  cat.id === product.categoryId
                    ? 'bg-forest-600 border-forest-600 text-white'
                    : 'bg-cream dark:bg-gray-900 border-forest-100 dark:border-gray-800 text-gray-800 dark:text-gray-200 hover:border-forest-300'}`}>
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${cat.id === product.categoryId ? 'bg-white/15' : 'bg-sage dark:bg-gray-800'}`}>
                  {categoryEmoji(cat.name)}
                </span>
                <span className="text-sm font-semibold leading-tight">{cat.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
