import type { Metadata } from 'next';
import { MyCartPage } from '@/views/MyCartPage';

export const metadata: Metadata = { title: 'My Cart' };

export default function Page() {
  return <MyCartPage />;
}
