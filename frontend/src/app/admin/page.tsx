import type { Metadata } from 'next';
import { AdminPage } from '@/views/AdminPage';

export const metadata: Metadata = { title: 'Admin Dashboard' };

export default function Page() {
  return <AdminPage />;
}
