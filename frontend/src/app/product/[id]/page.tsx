import type { Metadata } from 'next';
import { CactusDetailPage } from '@/views/CactusDetailPage';

export const metadata: Metadata = { title: 'Product Details' };

export default function Page() {
  return <CactusDetailPage />;
}
