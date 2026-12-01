import type { Metadata } from 'next';
import { SellerDashboardPage } from '@/views/SellerDashboardPage';

export const metadata: Metadata = { title: 'Seller Dashboard' };

export default function Page() {
  return <SellerDashboardPage />;
}
