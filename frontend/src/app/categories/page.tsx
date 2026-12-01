import type { Metadata } from 'next';
import { CategoriesPage } from '@/views/CategoriesPage';

export const metadata: Metadata = { title: 'Categories' };

export default function Page() {
  return <CategoriesPage />;
}
