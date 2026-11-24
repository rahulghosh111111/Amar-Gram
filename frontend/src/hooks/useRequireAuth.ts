// src/hooks/useRequireAuth.ts
import { useCallback } from 'react';
import { useAuth }     from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';

export function useRequireAuth() {
  const { isLoggedIn } = useAuth();
  const { openModal }  = useAuthModal();
  return useCallback((action: () => void, reason?: string) => {
    if (isLoggedIn) { action(); }
    else { openModal(reason ?? 'Please log in to continue.'); }
  }, [isLoggedIn, openModal]);
}
