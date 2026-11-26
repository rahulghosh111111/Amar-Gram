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

// ── Static metadata per category (icon + colour accent) ──────
const CATEGORY_META: Record<string, { icon: string; accent: string; bg: string; desc: string }> = {
  'Flowering & Ornamental Plants': { icon: '🌺', accent: 'text-terracotta-700 dark:text-terracotta-300', bg: 'bg-terracotta-50 dark:bg-terracotta-950', desc: 'Seasonal flowers, roses, hibiscus, marigolds and decorative outdoor foliage.' },
  'Fruit & Timber Saplings':       { icon: '🌳', accent: 'text-amber-700 dark:text-amber-400',           bg: 'bg-amber-50 dark:bg-amber-950',           desc: 'Grafted fruit trees (mango, guava, lemon and more) and shade/forestry saplings for farms and home gardens.' },
  'Indoor & Air-Purifying Plants': { icon: '🪴', accent: 'text-forest-700 dark:text-forest-300',         bg: 'bg-forest-100 dark:bg-forest-950',        desc: 'Low-maintenance houseplants, succulents and tabletop plants.' },
  'Pots & Planters':               { icon: '🏺', accent: 'text-orange-800 dark:text-orange-300',         bg: 'bg-orange-50 dark:bg-orange-950',         desc: 'Plastic, ceramic and clay pots in various sizes.' },
  'Gardening Supplies':            { icon: '🌾', accent: 'text-lime-800 dark:text-lime-300',             bg: 'bg-lime-50 dark:bg-lime-950',             desc: 'Potting soil mixes, organic manure and vermicompost, fertilisers and basic gardening tools.' },
};

const FALLBACK_META = { icon: '🌿', accent: 'text-forest-700 dark:text-forest-400', bg: 'bg-forest-50 dark:bg-forest-950', desc: 'Hand-picked plants and garden supplies from our nursery.' };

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
      .getAll(1, 50, selected.id)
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
          Browse the nursery by category. Select one to explore.
        </p>
      </div>

      {/* Category cards grid */}
      {catsLoading ? (
        <SkeletonCategoryGrid count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
          {categories.map((cat) => {
            const meta    = CATEGORY_META[cat.name] ?? FALLBACK_META;
            const isActive = selected?.id === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setSelected(cat)}
                className={cn(
                  'text-left rounded-xl border p-6 transition-all duration-200 group',
                  isActive
                    ? 'border-forest-400 dark:border-forest-600 bg-forest-50 dark:bg-forest-950 shadow-sm ring-2 ring-forest-200 dark:ring-forest-800'
                    : 'border-forest-100 dark:border-gray-700 bg-sage dark:bg-gray-900 hover:border-forest-300 hover:shadow-sm',
                )}
              >
                {/* Icon */}
                <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center text-2xl mb-4', meta.bg)}>
                  {meta.icon}
                </div>

                {/* Name */}
                <h3 className={cn('font-display text-lg mb-1 transition-colors', isActive ? 'text-forest-700 dark:text-forest-300' : 'text-gray-900 dark:text-white')}>
                  {cat.name}
                </h3>

                {/* Description */}
                <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed mb-3 line-clamp-3">
                  {cat.description ?? meta.desc}
                </p>

                {/* Species count badge */}
                <span className={cn('text-[11px] font-semibold', meta.accent)}>
                  {isActive && !cactiLoading ? `${cacti.length} ${cacti.length === 1 ? 'product' : 'products'}` : 'View products →'}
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
                {(CATEGORY_META[selected.name] ?? FALLBACK_META).icon}
              </span>
              <div>
                <h2 className="font-display text-2xl text-gray-900 dark:text-white leading-tight">
                  {selected.name}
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
              icon={CATEGORY_META[selected.name]?.icon ?? '🌿'}
              title={`Nothing in ${selected.name} yet`}
              description="This category is empty right now. New specimens are added regularly — check back soon!"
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
