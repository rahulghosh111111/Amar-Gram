import { redirect } from 'next/navigation';

// Unknown URLs go to the home page (same behaviour as the old React Router app)
export default function NotFound() {
  redirect('/home');
}
