import type { Metadata } from 'next';
import { DeliveriesPage } from '@/views/DeliveriesPage';

export const metadata: Metadata = { title: 'My Deliveries' };

export default function Page() {
  return <DeliveriesPage />;
}
