'use client';

import { useState, type ReactNode } from 'react';
import { Sidebar } from '../components/sidebar/Sidebar';
import { Header } from '../components/header/Header';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from '../components/brand/BrandMark';

export function MainLayout({ children }: { children: ReactNode }) {
  const [sidebarOpen,      setSidebarOpen]      = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { theme, toggleTheme } = useTheme();

  return (
    <div className={`flex min-h-screen bg-mint dark:bg-gray-950 ${theme === 'dark' ? 'dark' : ''}`}>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={sidebarOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onClose={() => setSidebarOpen(false)}
      />

      <div className={`flex flex-col flex-1 min-w-0 transition-all duration-300 ${
        sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-60'
      }`}>
        <Header
          onMenuClick={() => setSidebarOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 p-6 overflow-y-auto">
          {children}
        </main>
        <footer className="border-t border-gray-200 dark:border-gray-800 px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-400">
          <span className="flex items-center gap-2 font-display text-base text-forest-600 dark:text-gray-300">
            <BrandMark size={28} /> Amar Gram <span lang="bn" className="text-sm text-gray-400">· আমার গ্রাম</span>
          </span>
          <div className="flex gap-4">
            {['About','FAQ','Shipping','Contact','Privacy'].map((l) => (
              <a key={l} className="hover:text-forest-600 transition-colors cursor-pointer">{l}</a>
            ))}
          </div>
          <span>© {new Date().getFullYear()} Amar Gram</span>
        </footer>
      </div>
    </div>
  );
}
