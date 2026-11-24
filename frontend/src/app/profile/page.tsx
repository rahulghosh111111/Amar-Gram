import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProfilePage } from '@/views/ProfilePage';

export const metadata: Metadata = { title: 'My Profile' };

// Suspense is required because the view reads ?tab= with useSearchParams()
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ProfilePage />
    </Suspense>
  );
}
