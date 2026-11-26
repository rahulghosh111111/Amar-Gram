import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HomePage } from '@/views/HomePage';

export const metadata: Metadata = { title: 'Shop' };

// Suspense is required because the view reads ?category= with useSearchParams()
export default function Page() {
  return (
    <Suspense fallback={null}>
      <HomePage />
    </Suspense>
  );
}
