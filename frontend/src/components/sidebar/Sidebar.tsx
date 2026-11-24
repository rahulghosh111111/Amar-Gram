'use client';

// src/components/sidebar/Sidebar.tsx
import Link            from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth }      from '../../context/AuthContext';
import { useCart }      from '../../context/CartContext';
import { useAuthModal } from '../../context/AuthModalContext';
import { cn }           from '../../utils/cn';

interface SidebarProps {
  collapsed:        boolean;
  mobileOpen:       boolean;
  onToggleCollapse: () => void;
  onClose:          () => void;
}

export function Sidebar({ collapsed, mobileOpen, onToggleCollapse, onClose }: SidebarProps) {
  const { totalItems }          = useCart();
  const { isLoggedIn, isAdmin } = useAuth();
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
    ...(isAdmin ? [{
      title: 'System',
      items: [{ to: '/admin', icon: '⚙️', label: 'Admin Dashboard', protected: false }],
    }] : []),
  ];

  return (
    <aside className={cn(
      'fixed top-0 left-0 h-screen z-50 flex flex-col bg-[#1a2e1a] text-green-100',
      'transition-all duration-300 ease-in-out overflow-hidden',
      collapsed ? 'lg:w-16' : 'lg:w-60',
      'w-60',
      mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
    )}>
      <div className="flex items-center gap-3 px-5 py-6 border-b border-white/10 flex-shrink-0">
        <div className="w-9 h-9 bg-amber-400 rounded-xl flex items-center justify-center text-xl flex-shrink-0 shadow-sm">🌵</div>
        <span className={cn('font-display text-xl text-white whitespace-nowrap transition-all duration-200', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>
          CactusMart
        </span>
      </div>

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
                    className="relative flex items-center gap-3 px-5 py-2.5 text-sm font-medium w-full text-left text-green-200/40 hover:text-green-200/70 hover:bg-white/5 transition-colors">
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
                    active ? 'text-white bg-white/10' : 'text-green-200/70 hover:text-white hover:bg-white/6',
                  )}>
                  {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-amber-400 rounded-r" />}
                  <span className="text-lg w-6 text-center flex-shrink-0">{item.icon}</span>
                  <span className={cn('whitespace-nowrap transition-all duration-200 flex-1', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>{item.label}</span>
                  {item.badge !== undefined && !collapsed && (
                    <span className="ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full bg-cactus-400 text-white">{item.badge}</span>
                  )}
                  {collapsed && item.badge !== undefined && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-cactus-400 rounded-full" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <button onClick={onToggleCollapse}
        className="hidden lg:flex items-center gap-3 px-5 py-4 border-t border-white/10 text-green-200/60 hover:text-white transition-colors duration-150 text-sm flex-shrink-0">
        <span className={cn('text-lg transition-transform duration-300', collapsed ? 'rotate-180' : 'rotate-0')}>◀</span>
        <span className={cn('whitespace-nowrap transition-all duration-200', collapsed ? 'lg:opacity-0 lg:w-0 lg:overflow-hidden' : 'opacity-100')}>Collapse</span>
      </button>
    </aside>
  );
}
