'use client';

// src/components/cactus/CactusCard.tsx
// One product tile: picture, category, English + Bengali name, pack size,
// rating and price, with a round button. Clicking anywhere opens /product/:id (buying happens there).

import { categoryEmoji } from '../../utils/categoryEmoji';
import { useRouter } from 'next/navigation';
import { CactusListItem } from '../../types';
import { formatPrice } from '@/utils/money';
import { cn } from '../../utils/cn';
import { isAvailable, LOW_STOCK } from '@/utils/grocery';

interface CactusCardProps {
  cactus: CactusListItem;
}

export function CactusCard({ cactus }: CactusCardProps) {
  const router  = useRouter();
  const soldOut = !cactus.hasAuction && !isAvailable(cactus);
  const lowStock = !soldOut && cactus.stockQty != null && cactus.stockQty <= LOW_STOCK;
  const open    = () => router.push(`/product/${cactus.id}`);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === 'Enter' && open()}
      aria-label={`${cactus.name}${cactus.packSize ? `, ${cactus.packSize}` : ''}, ${formatPrice(Number(cactus.basePrice))}`}
      className="group bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden cursor-pointer shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-xl hover:border-forest-200 dark:hover:border-forest-800 flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
    >
      {/* ── Picture ── */}
      <div className="relative aspect-[4/3] bg-sage dark:bg-forest-950 overflow-hidden flex items-center justify-center">
        {cactus.thumbnailUrl ? (
          <img
            src={cactus.thumbnailUrl}
            alt={cactus.name}
            loading="lazy"
            className={cn('w-full h-full object-cover transition-transform duration-500 group-hover:scale-105', soldOut && 'grayscale-[60%] opacity-80')}
          />
        ) : (
          <span className={cn('text-6xl sm:text-7xl select-none transition-transform duration-500 group-hover:scale-110', soldOut && 'grayscale opacity-60')}>
            {categoryEmoji(cactus.categoryName, cactus.name)}
          </span>
        )}

        <span className="absolute top-2.5 left-2.5 max-w-[75%] truncate text-[10px] sm:text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/90 dark:bg-gray-900/90 text-terracotta-700 dark:text-terracotta-300 shadow-sm">
          {cactus.categoryName}
        </span>

        {cactus.hasAuction ? (
          <span className="absolute top-2.5 right-2.5 flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-1 rounded-full bg-red-600 text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />Live
          </span>
        ) : soldOut ? (
          <span className="absolute top-2.5 right-2.5 text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full bg-gray-900/80 text-white">
            Out of Stock
          </span>
        ) : lowStock && (
          <span className="absolute top-2.5 right-2.5 text-[10px] font-bold px-2 py-1 rounded-full bg-amber-500 text-white">
            Only {cactus.stockQty} left
          </span>
        )}
      </div>

      {/* ── Details ── */}
      <div className="p-3.5 sm:p-4 flex flex-col flex-1 gap-1">
        <h3 className="text-sm sm:text-[15px] font-semibold text-gray-900 dark:text-white leading-snug line-clamp-2">
          {cactus.name}
        </h3>
        {cactus.nameBn && (
          <p lang="bn" className="text-[13px] text-gray-500 dark:text-gray-400 leading-snug truncate">{cactus.nameBn}</p>
        )}
        {cactus.sellerName && (
          <p className="text-[11px] text-gray-400 truncate">🏪 by {cactus.sellerName}</p>
        )}
        {cactus.packSize && (
          <span className="self-start text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
            {cactus.packSize}
          </span>
        )}
        {cactus.ratingCount > 0 && (
          <p className="text-xs text-amber-500">
            ★ <span className="font-semibold text-gray-700 dark:text-gray-300">{cactus.rating.toFixed(1)}</span>
            <span className="text-gray-400"> ({cactus.ratingCount})</span>
          </p>
        )}

        <div className="flex items-end justify-between gap-2 mt-auto pt-2">
          <div className="min-w-0">
            {cactus.hasAuction && <p className="text-[10px] text-gray-400 leading-none mb-0.5">starts at</p>}
            <p className={cn('text-base sm:text-lg font-bold', soldOut ? 'text-gray-400' : 'text-terracotta-600 dark:text-terracotta-400')}>
              {formatPrice(Number(cactus.basePrice))}
            </p>
          </div>
          <span
            aria-hidden
            className={cn(
              'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors text-white',
              soldOut ? 'bg-gray-400 dark:bg-gray-600' : cactus.hasAuction ? 'bg-red-600 group-hover:bg-red-700' : 'bg-forest-600 group-hover:bg-forest-700',
            )}>
            {cactus.hasAuction ? '🔨' : soldOut ? '🔔' : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
