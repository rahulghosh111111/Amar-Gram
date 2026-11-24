import type { Metadata } from 'next';
import { HomePage } from '@/views/HomePage';

export const metadata: Metadata = { title: 'Browse Cacti' };

export default function Page() {
  return <HomePage />;
}
