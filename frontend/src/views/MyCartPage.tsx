'use client';

// src/views/MyCartPage.tsx
import { categoryEmoji } from '../utils/categoryEmoji';
import { useRouter } from 'next/navigation';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { EmptyState } from '../components/ui/EmptyState';
import { useStoreConfig, estimateTotals } from '../hooks/useStoreConfig';
import { formatPrice } from '../utils/money';
import { cn } from '../utils/cn';

// Note: the old promo-code box was removed. Its discounts were only shown in
// the browser and never applied by the server, so customers would have been
// charged more than this page showed. Add promo codes on the server first if needed.

export function MyCartPage() {
  const router                           = useRouter();
  const { items, totalItems, subtotal, removeFromCart, updateQty, clearCart } = useCart();
  const { showToast }                    = useToast();
  const config                           = useStoreConfig();

  // ── Calculations (estimate; the server calculates the final amount) ──
  const { shipping, tax, total } = estimateTotals(subtotal, config);
  const freeFrom = config.shippingFreeFrom;

  // ── Empty cart ─────────────────────────────────────────────
  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto">
        <h1 className="font-display text-3xl text-forest-600 dark:text-white mb-8">My Cart</h1>
        <EmptyState
          icon="🛒"
          title="Your cart is empty"
          description="Looks like you haven't added anything yet. Browse the shop and fill your basket!"
          action={{ label: 'Browse Collection', onClick: () => router.push('/home') }}
          secondaryAction={{ label: 'All categories', onClick: () => router.push('/categories') }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-display text-3xl text-forest-600 dark:text-white">My Cart</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {totalItems} {totalItems === 1 ? 'item' : 'items'}
          </p>
        </div>
        <button
          onClick={() => { clearCart(); showToast('Cart cleared.'); }}
          className="text-sm text-red-400 hover:text-red-500 transition-colors"
        >
          Clear all
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Left: item list ─────────────────────────────── */}
        <div className="lg:col-span-2 flex flex-col gap-3">

          {/* Free shipping progress */}
          {subtotal < freeFrom && (
            <div className="bg-amber-50 dark:bg-amber-950 border border-amber-100 dark:border-amber-900 rounded-xl px-4 py-3">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="text-amber-800 dark:text-amber-300 font-medium">
                  Add {formatPrice(freeFrom - subtotal)} more for free shipping!
                </span>
                <span className="text-amber-600 dark:text-amber-400 text-xs">
                  {formatPrice(subtotal)} / {formatPrice(freeFrom)}
                </span>
              </div>
              <div className="h-1.5 bg-amber-200 dark:bg-amber-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min((subtotal / freeFrom) * 100, 100)}%` }}
                />
              </div>
            </div>
          )}

          {subtotal >= freeFrom && (
            <div className="bg-forest-50 dark:bg-forest-950 border border-forest-100 dark:border-forest-900 rounded-xl px-4 py-3 text-sm text-forest-700 dark:text-forest-300 font-medium flex items-center gap-2">
              🚚 You've unlocked free shipping!
            </div>
          )}

          {/* Items */}
          <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className={cn(
                  'flex items-center gap-4 p-4',
                  idx < items.length - 1 && 'border-b border-gray-100 dark:border-gray-800',
                )}
              >
                {/* Thumbnail */}
                <div className="w-20 h-20 rounded-xl bg-forest-50 dark:bg-forest-950 flex-shrink-0 overflow-hidden flex items-center justify-center">
                  {item.thumbnailUrl
                    ? <img src={item.thumbnailUrl} alt={item.name} className="w-full h-full object-cover" />
                    : <span className="text-3xl">{categoryEmoji(item.categoryName, item.name)}</span>
                  }
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white truncate">{item.name}</p>
                      <p className="text-xs text-forest-600 dark:text-forest-400 mt-0.5">{item.categoryName}</p>
                      {item.inStock === false && (
                        <p className="text-xs font-semibold text-red-600 dark:text-red-400 mt-1">Out of stock: please remove it to check out</p>
                      )}
                    </div>
                    <button
                      onClick={() => { removeFromCart(item.id); showToast(`${item.name} removed.`); }}
                      className="text-gray-300 dark:text-gray-600 hover:text-red-400 dark:hover:text-red-400 transition-colors flex-shrink-0 p-1"
                      title="Remove item"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    {/* Qty stepper */}
                    <div className="flex items-center gap-1 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
                      <button
                        onClick={() => updateQty(item.id, item.quantity - 1)}
                        className="w-8 h-8 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-lg leading-none"
                      >
                        −
                      </button>
                      <span className="w-9 text-center text-sm font-medium text-gray-900 dark:text-white">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQty(item.id, item.quantity + 1)}
                        className="w-8 h-8 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-lg leading-none"
                      >
                        +
                      </button>
                    </div>

                    {/* Line total */}
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {formatPrice(item.price * item.quantity)}
                      {item.quantity > 1 && (
                        <span className="ml-1 text-xs font-normal text-gray-400">
                          ({formatPrice(item.price)} each)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Continue shopping */}
          <button
            onClick={() => router.push('/home')}
            className="text-sm text-forest-600 dark:text-forest-400 hover:underline self-start mt-1"
          >
            ← Continue Shopping
          </button>
        </div>

        {/* ── Right: order summary ─────────────────────────── */}
        <div className="flex flex-col gap-4">

          {/* Price breakdown */}
          <div className="bg-cream dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">Order Summary</p>

            <div className="flex flex-col gap-2 text-sm">
              <Row label="Subtotal" value={formatPrice(subtotal)} />
              <Row
                label="Shipping"
                value={shipping === 0 ? 'Free 🚚' : formatPrice(shipping)}
                valueClass={shipping === 0 ? 'text-forest-600 dark:text-forest-400' : ''}
              />
              {config.taxRate > 0 && (
                <Row label={`Tax (${Math.round(config.taxRate * 1000) / 10}%)`} value={formatPrice(tax)} />
              )}
            </div>

            <div className="border-t border-gray-100 dark:border-gray-800 pt-3 flex items-center justify-between">
              <span className="font-bold text-gray-900 dark:text-white">Total</span>
              <span className="font-bold text-xl text-gray-900 dark:text-white">{formatPrice(total)}</span>
            </div>

            <button
              onClick={() => router.push('/checkout')}
              disabled={items.some(i => i.inStock === false)}
              className="w-full py-3.5 rounded-xl bg-forest-600 hover:bg-forest-700 active:bg-forest-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-base transition-all duration-200 shadow-sm hover:shadow-md mt-1"
            >
              Proceed to Checkout →
            </button>

            {/* Trust badges */}
            <div className="flex items-center justify-center gap-4 pt-2">
              {['🔒 Secure payment', '📅 Dates checked', '🚚 Home delivery'].map((t) => (
                <span key={t} className="text-[10px] text-gray-400 dark:text-gray-500">{t}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, valueClass = '' }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between text-gray-600 dark:text-gray-400">
      <span>{label}</span>
      <span className={cn('font-medium text-gray-800 dark:text-gray-200', valueClass)}>{value}</span>
    </div>
  );
}
