'use client';

// src/views/CategoriesPage.tsx
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { categoryService } from '../services/categoryService';
import { cactusService } from '../services/cactusService';
import { Category, CactusListItem } from '../types';
import { CactusCard } from '../components/cactus/CactusCard';
import { SkeletonCategoryGrid, SkeletonGrid } from '../components/ui/LoadingSkeleton';
import { EmptyState, NetworkErrorEmpty } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';
import { cn } from '../utils/cn';
import { categoryEmoji } from '../utils/categoryEmoji';

// ── Colour accents, rotated across the categories ────────────
const ACCENTS = [
  { accent: 'text-terracotta-700 dark:text-terracotta-300', bg: 'bg-terracotta-50 dark:bg-terracotta-950' },
  { accent: 'text-amber-700 dark:text-amber-400',           bg: 'bg-amber-50 dark:bg-amber-950' },
  { accent: 'text-forest-700 dark:text-forest-300',         bg: 'bg-forest-100 dark:bg-forest-950' },
  { accent: 'text-orange-800 dark:text-orange-300',         bg: 'bg-orange-50 dark:bg-orange-950' },
  { accent: 'text-yellow-800 dark:text-yellow-300',         bg: 'bg-yellow-50 dark:bg-yellow-950' },
];
const metaFor = (cat: Category, index: number) => ({ icon: categoryEmoji(cat.name), ...ACCENTS[index % ACCENTS.length] });

// ── Component ─────────────────────────────────────────────────
export function CategoriesPage() {
  const router   = useRouter();

  const [categories,    setCategories]    = useState<Category[]>([]);
  const [catsLoading,   setCatsLoading]   = useState(true);
  const [catsError,     setCatsError]     = useState(false);

  const [selected,      setSelected]      = useState<Category | null>(null);
  const [cacti,         setCacti]         = useState<CactusListItem[]>([]);
  const [cactiLoading,  setCactiLoading]  = useState(false);
  const [cactiError,    setCactiError]    = useState(false);

  // ── Load categories ────────────────────────────────────────
  useEffect(() => {
    setCatsLoading(true);
    setCatsError(false);
    categoryService
      .getAll()
      .then((cats) => {
        setCategories(cats);
        if (cats.length > 0) setSelected(cats[0]); // auto-select first
      })
      .catch(() => setCatsError(true))
      .finally(() => setCatsLoading(false));
  }, []);

  // ── Load cacti whenever selected category changes ──────────
  useEffect(() => {
    if (!selected) return;
    setCactiLoading(true);
    setCactiError(false);
    cactusService
      .getAll(1, 100, selected.id, undefined, 'name')
      .then((paged) => setCacti(paged.items))
      .catch(() => setCactiError(true))
      .finally(() => setCactiLoading(false));
  }, [selected]);

  // ── Error state ────────────────────────────────────────────
  if (catsError) {
    return (
      <NetworkErrorEmpty onRetry={() => window.location.reload()} />
    );
  }

  return (
    <div className="max-w-6xl mx-auto">

      {/* Page heading */}
      <div className="mb-8">
        <h1 className="font-display text-3xl text-forest-600 dark:text-white mb-1">Categories</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {categories.length ? `${categories.length} categories. ` : ''}Select one to see its products. <span lang="bn">বিভাগ বেছে নিন।</span>
        </p>
      </div>

      {/* Category cards grid */}
      {catsLoading ? (
        <SkeletonCategoryGrid count={4} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 mb-10">
          {categories.map((cat, index) => {
            const meta    = metaFor(cat, index);
            const isActive = selected?.id === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setSelected(cat)}
                className={cn(
                  'text-left rounded-xl border p-4 transition-all duration-200 group',
                  isActive
                    ? 'border-forest-400 dark:border-forest-600 bg-forest-50 dark:bg-forest-950 shadow-sm ring-2 ring-forest-200 dark:ring-forest-800'
                    : 'border-forest-100 dark:border-gray-700 bg-sage dark:bg-gray-900 hover:border-forest-300 hover:shadow-sm',
                )}
              >
                {/* Icon */}
                <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center text-2xl mb-3', meta.bg)}>
                  {meta.icon}
                </div>

                {/* Name */}
                <h3 className={cn('font-semibold text-sm leading-snug transition-colors', isActive ? 'text-forest-700 dark:text-forest-300' : 'text-gray-900 dark:text-white')}>
                  {cat.name}
                </h3>
                {cat.nameBn && <p lang="bn" className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 mb-2">{cat.nameBn}</p>}
                {cat.description && <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed mb-2 line-clamp-2">{cat.description}</p>}

                {/* Species count badge */}
                <span className={cn('text-[11px] font-semibold', meta.accent)}>
                  {cat.productCount != null ? `${cat.productCount} ${cat.productCount === 1 ? 'product' : 'products'}` : 'View products →'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected category section */}
      {selected && (
        <section>
          {/* Section header */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <span className="text-2xl">
                {categoryEmoji(selected.name)}
              </span>
              <div>
                <h2 className="font-display text-2xl text-gray-900 dark:text-white leading-tight">
                  {selected.name}
                  {selected.nameBn && <span lang="bn" className="ml-2 text-lg text-gray-500 dark:text-gray-400">{selected.nameBn}</span>}
                </h2>
                {!cactiLoading && (
                  <p className="text-sm text-gray-400 dark:text-gray-500">
                    {cacti.length} {cacti.length === 1 ? 'product' : 'products'} available
                  </p>
                )}
              </div>
            </div>

            {/* Live auction indicator */}
            {!cactiLoading && cacti.some((c) => c.hasAuction) && (
              <Badge variant="danger" pulse>
                {cacti.filter((c) => c.hasAuction).length} live auction{cacti.filter((c) => c.hasAuction).length > 1 ? 's' : ''}
              </Badge>
            )}
          </div>

          {/* Divider */}
          <div className="border-t border-gray-100 dark:border-gray-800 mb-6" />

          {/* Cacti grid */}
          {cactiLoading ? (
            <SkeletonGrid count={3} />
          ) : cactiError ? (
            <NetworkErrorEmpty onRetry={() => setSelected({ ...selected })} />
          ) : cacti.length === 0 ? (
            <EmptyState
              icon={categoryEmoji(selected.name)}
              title={`Nothing in ${selected.name} yet`}
              description="This category is empty right now. New products are added regularly — check back soon!"
              action={{ label: 'Browse all categories', onClick: () => setSelected(categories[0] ?? null) }}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {cacti.map((c) => (
                <CactusCard key={c.id} cactus={c} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Empty categories state */}
      {!catsLoading && categories.length === 0 && (
        <EmptyState
          icon="🏷️"
          title="No categories found"
          description="Categories haven't been set up yet. Check back soon."
          action={{ label: 'Go home', onClick: () => router.push('/home') }}
        />
      )}
    </div>
  );
}
