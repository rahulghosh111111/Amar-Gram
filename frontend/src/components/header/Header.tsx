'use client';

import { usePathname } from 'next/navigation';
import { BrandMark }   from '../brand/BrandMark';

interface HeaderProps {
  onMenuClick:   () => void;
  theme:         'light' | 'dark';
  onToggleTheme: () => void;
}

const BREADCRUMBS: Record<string, { root: string; page: string }> = {
  '/home':       { root: 'Amar Gram', page: 'Shop' },
  '/product':    { root: 'Amar Gram', page: 'Product Details' },
  '/categories': { root: 'Amar Gram', page: 'Categories' },
  '/auctions':   { root: 'Amar Gram', page: 'Live Auctions' },
  '/my-bids':    { root: 'Amar Gram', page: 'My Bids' },
  '/admin':      { root: 'Amar Gram', page: 'Admin Dashboard' },
  '/track':      { root: 'My Orders', page: 'Track Order' },
  '/deliveries': { root: 'Amar Gram', page: 'My Deliveries' },
  '/checkout':   { root: 'Amar Gram', page: 'Checkout' },
  '/my-cart':    { root: 'Amar Gram', page: 'My Cart' },
  '/profile':    { root: 'Amar Gram', page: 'My Profile' },
  '/seller':     { root: 'Amar Gram', page: 'Seller Dashboard' },
  '/sell':       { root: 'Amar Gram', page: 'Sell on Amar Gram' },
};

// The top navigation bar, in the brand's Deep Forest Green.
export function Header({ onMenuClick, theme, onToggleTheme }: HeaderProps) {
  const pathname = usePathname() ?? '';

  // Match by prefix so /product/5 works too
  const matched  = Object.keys(BREADCRUMBS).find((k) => pathname.startsWith(k));
  const crumb    = matched
    ? BREADCRUMBS[matched]
    : { root: 'Amar Gram', page: 'Page' };

  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 sm:px-6 bg-forest-600 dark:bg-forest-950 border-b border-white/10 text-white">

      {/* Left — hamburger + logo (phones) + breadcrumb */}
      <div className="flex items-center gap-3">
        {/* Mobile hamburger */}
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-white/80 hover:bg-white/10 transition-colors"
          aria-label="Open menu"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        {/* On phones the sidebar is hidden, so show the logo here */}
        <BrandMark size={34} className="lg:hidden" />

        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
          <span className="text-forest-200 hidden sm:inline">{crumb.root}</span>
          <svg className="w-3.5 h-3.5 text-white/30 hidden sm:block" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          <span className="font-semibold text-white">{crumb.page}</span>
        </nav>
      </div>

      {/* Right — search + theme toggle */}
      <div className="flex items-center gap-3">

        {/* Search bar (decorative — hook up to router search if needed) */}
        <div className="hidden sm:flex items-center gap-2 bg-white/10 border border-white/15 rounded-lg px-3 py-1.5 text-sm text-white/60 cursor-pointer hover:border-white/40 transition-colors min-w-[180px]">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
          </svg>
          Search groceries...
        </div>

        {/* Dark/Light toggle */}
        <button
          onClick={onToggleTheme}
          aria-label="Toggle theme"
          className={`
            relative w-12 h-6 rounded-full transition-colors duration-300
            ${isDark ? 'bg-terracotta-500' : 'bg-white/25'}
          `}
        >
          <span
            className={`
              absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm
              flex items-center justify-center text-xs
              transition-transform duration-300
              ${isDark ? 'translate-x-6' : 'translate-x-0'}
            `}
          >
            {isDark ? '🌙' : '☀️'}
          </span>
        </button>
      </div>
    </header>
  );
}
