'use client';

// src/components/cactus/CactusCard.tsx
// Shows: image, category, name, description, price, star rating.
// No cart actions on the card — everything is on the detail page.
// Clicking anywhere on the card navigates to /product/:id

import { categoryEmoji } from '../../utils/categoryEmoji';
import { useRouter } from 'next/navigation';
import { CactusListItem } from '../../types';
import { Badge } from '../ui/Badge';
import { formatPrice } from '@/utils/money';

interface CactusCardProps {
  cactus: CactusListItem;
}

// ── Star rating renderer ───────────────────────────────────────
function StarRating({ rating, count }: { rating: number; count: number }) {
  const full  = Math.floor(rating);
  const half  = rating - full >= 0.5;
  const empty = 5 - full - (half ? 1 : 0);

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-0.5">
        {Array.from({ length: full  }).map((_, i) => (
          <Star key={`f${i}`} type="full" />
        ))}
        {half && <Star type="half" />}
        {Array.from({ length: empty }).map((_, i) => (
          <Star key={`e${i}`} type="empty" />
        ))}
      </div>
      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
        {rating.toFixed(1)}
      </span>
      <span className="text-[11px] text-gray-400 dark:text-gray-500">
        ({count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count})
      </span>
    </div>
  );
}

function Star({ type }: { type: 'full' | 'half' | 'empty' }) {
  if (type === 'full') {
    return (
      <svg className="w-3.5 h-3.5 text-amber-400" viewBox="0 0 20 20" fill="currentColor">
        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.518 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118L2.05 10.1c-.783-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.518-4.674z" />
      </svg>
    );
  }
  if (type === 'half') {
    return (
      <svg className="w-3.5 h-3.5" viewBox="0 0 20 20">
        <defs>
          <linearGradient id="halfGrad">
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#d1d5db" />
          </linearGradient>
        </defs>
        <path fill="url(#halfGrad)" d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.518 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118L2.05 10.1c-.783-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.518-4.674z" />
      </svg>
    );
  }
  return (
    <svg className="w-3.5 h-3.5 text-gray-300 dark:text-gray-600" viewBox="0 0 20 20" fill="currentColor">
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.518 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118L2.05 10.1c-.783-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.518-4.674z" />
    </svg>
  );
}

// ── Card ───────────────────────────────────────────────────────
export function CactusCard({ cactus }: CactusCardProps) {
  const router   = useRouter();

  const handleClick = () => {
    router.push(`/product/${cactus.id}`);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => e.key === 'Enter' && handleClick()}
      className="group bg-sage dark:bg-gray-900 border border-forest-100 dark:border-gray-700 rounded-xl overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:shadow-xl hover:border-forest-200 dark:hover:border-forest-800 flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
    >
      {/* ── Image ─────────────────────────────────────────── */}
      <div className="relative h-52 bg-forest-100 dark:bg-forest-950 overflow-hidden flex items-center justify-center flex-shrink-0">
        {cactus.thumbnailUrl ? (
          <img
            src={cactus.thumbnailUrl}
            alt={cactus.name}
            className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${!cactus.hasAuction && cactus.inStock === false ? 'grayscale-[60%] opacity-80' : ''}`}
            loading="lazy"
          />
        ) : (
          <span className="text-7xl select-none">{categoryEmoji(cactus.categoryName)}</span>
        )}

        {/* Category badge — top left */}
        <div className="absolute top-3 left-3">
          <Badge variant="gold">{cactus.categoryName}</Badge>
        </div>

        {/* Live auction / out of stock badge — top right */}
        {cactus.hasAuction ? (
          <div className="absolute top-3 right-3">
            <Badge variant="danger" pulse>Live Bid</Badge>
          </div>
        ) : cactus.inStock === false && (
          <div className="absolute top-3 right-3">
            <span className="inline-block text-[11px] font-bold uppercase tracking-wide bg-gray-900/80 text-white px-2.5 py-1 rounded-full">Out of Stock</span>
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-all duration-300 flex items-end justify-center pb-4">
          <span className="opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all duration-200 bg-white dark:bg-gray-900 text-gray-900 dark:text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg">
            {cactus.hasAuction ? '🔨 View Auction' : '👁 View Details'}
          </span>
        </div>
      </div>

      {/* ── Body ──────────────────────────────────────────── */}
      <div className="p-4 flex flex-col flex-1 gap-2">

        {/* Category text label */}
        <p className="text-[11px] font-semibold text-forest-600 dark:text-forest-400 uppercase tracking-wider">
          {cactus.categoryName}
        </p>

        {/* Name */}
        <h3 className="font-display text-lg text-gray-900 dark:text-white leading-snug line-clamp-1">
          {cactus.name}
        </h3>

        {/* Description */}
        <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2 leading-relaxed flex-1">
          {cactus.description ?? 'Fresh from the Pushpayan nursery.'}
        </p>

        {/* ── Rating ─────────────────────────────────────── */}
        {cactus.ratingCount > 0 && (
          <StarRating rating={cactus.rating} count={cactus.ratingCount} />
        )}

        {/* ── Footer: price + cta hint ────────────────────── */}
        <div className="flex items-center justify-between pt-2 border-t border-forest-100 dark:border-gray-800 mt-auto">

          {/* Price */}
          <div>
            {cactus.hasAuction ? (
              <div>
                <p className="text-[10px] text-gray-400 leading-none mb-0.5">starts at</p>
                <p className="text-lg font-bold text-terracotta-600 dark:text-terracotta-400">
                  {formatPrice(Number(cactus.basePrice))}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-[10px] text-gray-400 leading-none mb-0.5">price</p>
                <p className="text-lg font-bold text-terracotta-600 dark:text-terracotta-400">
                  {formatPrice(Number(cactus.basePrice))}
                </p>
              </div>
            )}
          </div>

          {/* Status pill */}
          {cactus.hasAuction ? (
            <span className="flex items-center gap-1 text-[11px] font-semibold text-red-500 bg-red-50 dark:bg-red-950 px-2.5 py-1 rounded-full border border-red-100 dark:border-red-900">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              Live
            </span>
          ) : cactus.inStock === false ? (
            <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 group-hover:underline">
              🔔 Notify me
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-terracotta-600 dark:text-terracotta-400 group-hover:underline">
              Buy →
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
