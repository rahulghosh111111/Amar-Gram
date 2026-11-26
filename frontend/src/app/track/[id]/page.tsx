import type { Metadata } from 'next';
import { TrackOrderPage } from '@/views/TrackOrderPage';

export const metadata: Metadata = { title: 'Track Order' };

export default function Page() {
  return <TrackOrderPage />;
}
