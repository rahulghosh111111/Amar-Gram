// Root layout: wraps every page. Runs on the server.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DM_Sans, DM_Serif_Display } from 'next/font/google';
import { Providers }  from './providers';
import { MainLayout } from '@/layouts/MainLayout';
import './globals.css';

// Fonts are downloaded at build time and self-hosted by Next.js
const dmSans  = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-dm-sans' });
const dmSerif = DM_Serif_Display({ subsets: ['latin'], weight: '400', variable: '--font-dm-serif' });

export const metadata: Metadata = {
  title:       { default: 'Amar Gram · আমার গ্রাম', template: '%s · Amar Gram' },
  description: 'Amar Gram grocery mart: fresh fruits and vegetables, rice, dal, spices, dairy, snacks, household and personal care products, delivered to your home.',
};

// Applies the saved dark/light theme before the first paint (no white flash)
const themeScript = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${dmSerif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <MainLayout>{children}</MainLayout>
        </Providers>
      </body>
    </html>
  );
}
