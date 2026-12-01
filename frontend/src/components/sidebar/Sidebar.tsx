'use client';

// src/components/sidebar/Sidebar.tsx
import Link            from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth }      from '../../context/AuthContext';
import { useCart }      from '../../context/CartContext';
import { useAuthModal } from '../../context/AuthModalContext';
import { cn }           from '../../utils/cn';
import { BrandMark }    from '../brand/BrandMark';

interface SidebarProps {
  collapsed:        boolean;
  mobileOpen:       boolean;
  onToggleCollapse: () => void;
  onClose:          () => void;
}

export function Sidebar({ collapsed, mobileOpen, onToggleCollapse, onClose }: SidebarProps) {
  const { totalItems }          = useCart();
  const { isLoggedIn, isAdmin, isDelivery, isSeller } = useAuth();
  const { openModal }           = useAuthModal();
  const pathname                = usePathname() ?? '';
  // Same rule as React Router's NavLink: compare the path only (ignore ?query)
  const isActive = (to: string) => {
    const path = to.split('?')[0];
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  const NAV_SECTIONS = [
    {
      title: 'Main',
      items: [{ to: '/home', icon: '🏠', label: 'Home', protected: false }],
    },
    {
      title: 'Shopping',
      items: [
        { to: '/my-cart',            icon: '🛒', label: 'My Cart',   protected: true,  badge: totalItems > 0 ? totalItems : undefined },
        { to: '/profile?tab=bids',   icon: '📋', label: 'My Bids',   protected: true  },
        { to: '/profile?tab=orders', icon: '📦', label: 'My Orders', protected: true  },
      ],
    },
    {
      title: 'Auctions',
      items: [{ to: '/auctions', icon: '🔨', label: 'Live Auctions', protected: false }],
    },
    {
      title: 'Sell',
      items: isSeller
        ? [{ to: '/seller', icon: '🏪', label: 'Seller Dashboard', protected: true }]
        : [{ to: '/sell', icon: '🏪', label: 'Sell on Amar Gram', protected: false }],
    },
    ...(isDelivery ? [{
      title: 'Delivery',
      items: [{ to: '/deliveries', icon: '🚚', label: 'My Deliveries', protected: true }],
    }] : []),
    ...(isAdmin ? [{
      title: 'System',
      items: [{ to: '/admin', icon: '⚙️', label: 'Admin Dashboard', protected: false }],
    }] : []),
  ];

  return (
    <aside className={cn(
      'fixed top-0 left-0 h-screen z-50 flex flex-col bg-forest-600 dark:bg-forest-950 text-forest-50',
      'transition-all duration-300 ease-in-out overflow-hidden',
      collapsed ? 'lg:w-16' : 'lg:w-60',
      'w-60',
      mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
    )}>
      {/* Logo — same height as the top bar so their bottom borders line up */}
      <Link href="/home" onClick={onClose} className="flex items-center gap-3 px-3 h-16 border-b border-white/10 flex-shrink-0">
        <BrandMark size={40} />
        <span className={cn('leading-none whitespace-nowrap transition-all duration-200', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>
          <span className="block text-[17px] font-bold tracking-[0.12em] text-white">AMAR GRAM</span>
          <span lang="bn" className="block mt-1 text-[12px] font-semibold tracking-[0.08em] text-forest-200">আমার গ্রাম</span>
        </span>
      </Link>

      <nav className="flex-1 overflow-y-auto py-4">
        {NAV_SECTIONS.map(section => (
          <div key={section.title} className="mb-2">
            <p className={cn('px-5 py-1 text-[10px] font-semibold tracking-[1.5px] uppercase text-white/30 whitespace-nowrap overflow-hidden transition-all duration-200', collapsed ? 'lg:opacity-0 lg:h-0 lg:py-0' : 'opacity-100')}>
              {section.title}
            </p>
            {section.items.map((item: any) => {
              if (item.protected && !isLoggedIn) {
                return (
                  <button key={item.to} onClick={() => { onClose(); openModal(`Please log in to view ${item.label.toLowerCase()}.`, 'login'); }}
                    className="relative flex items-center gap-3 px-5 py-2.5 text-sm font-medium w-full text-left text-forest-100/40 hover:text-forest-100/70 hover:bg-white/5 transition-colors">
                    <span className="text-lg w-6 text-center flex-shrink-0">{item.icon}</span>
                    <span className={cn('whitespace-nowrap transition-all duration-200 flex-1', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>{item.label}</span>
                    {!collapsed && <span className="text-[10px] text-white/20">🔒</span>}
                  </button>
                );
              }
              const active = isActive(item.to);
              return (
                <Link key={item.to} href={item.to} onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center gap-3 px-5 py-2.5 text-sm font-medium transition-colors duration-150',
                    active ? 'text-white bg-white/10' : 'text-forest-100/75 hover:text-white hover:bg-white/5',
                  )}>
                  {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-terracotta-400 rounded-r" />}
                  <span className="text-lg w-6 text-center flex-shrink-0">{item.icon}</span>
                  <span className={cn('whitespace-nowrap transition-all duration-200 flex-1', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>{item.label}</span>
                  {item.badge !== undefined && !collapsed && (
                    <span className="ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full bg-terracotta-500 text-white">{item.badge}</span>
                  )}
                  {collapsed && item.badge !== undefined && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-terracotta-400 rounded-full" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <button onClick={onToggleCollapse}
        className="hidden lg:flex items-center gap-3 px-5 py-4 border-t border-white/10 text-forest-100/60 hover:text-white transition-colors duration-150 text-sm flex-shrink-0">
        <span className={cn('text-lg transition-transform duration-300', collapsed ? 'rotate-180' : 'rotate-0')}>◀</span>
        <span className={cn('whitespace-nowrap transition-all duration-200', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>Collapse</span>
      </button>
    </aside>
  );
}
