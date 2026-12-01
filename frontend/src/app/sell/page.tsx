import type { Metadata } from 'next';
import { SellPage } from '@/views/SellPage';

export const metadata: Metadata = { title: 'Sell on Amar Gram' };

export default function Page() {
  return <SellPage />;
}
