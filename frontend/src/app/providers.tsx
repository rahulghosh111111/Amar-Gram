'use client';
// All app-wide React context providers. This must be a Client Component
// because contexts use state; the root layout (a Server Component) renders it.

import type { ReactNode } from 'react';
import { ThemeProvider }     from '@/context/ThemeContext';
import { ToastProvider }     from '@/context/ToastContext';
import { AuthProvider }      from '@/context/AuthContext';
import { AuthModalProvider } from '@/context/AuthModalContext';
import { CartProvider }      from '@/context/CartContext';
import { LiveProvider }      from '@/context/LiveContext';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <LiveProvider>
            <AuthModalProvider>
              <CartProvider>{children}</CartProvider>
            </AuthModalProvider>
          </LiveProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
