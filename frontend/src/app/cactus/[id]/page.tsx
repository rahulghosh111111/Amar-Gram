import type { Metadata } from 'next';
import { CactusDetailPage } from '@/views/CactusDetailPage';

export const metadata: Metadata = { title: 'Cactus Details' };

export default function Page() {
  return <CactusDetailPage />;
}
