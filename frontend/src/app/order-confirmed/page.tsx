import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderConfirmationPage } from '@/views/OrderConfirmationPage';

export const metadata: Metadata = { title: 'Order Confirmed' };

// Suspense is required because the view reads ?id= with useSearchParams()
export default function Page() {
  return (
    <Suspense fallback={null}>
      <OrderConfirmationPage />
    </Suspense>
  );
}
