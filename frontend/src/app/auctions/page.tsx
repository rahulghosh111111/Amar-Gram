import type { Metadata } from 'next';
import { AuctionsPage } from '@/views/AuctionsPage';

export const metadata: Metadata = { title: 'Live Auctions' };

export default function Page() {
  return <AuctionsPage />;
}
