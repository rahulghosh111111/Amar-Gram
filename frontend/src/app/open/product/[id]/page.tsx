'use client';

// /open/product/:id — the "Shop Now" link in back-in-stock emails.
// Opens the product in the Amar Gram app when it is installed, otherwise
// shows it on this website:
//  • Android: an intent:// link; Chrome opens the app, or the fallback URL
//    (this website's product page) when the app is not installed.
//  • iPhone: tries the app's link, then falls back after a moment.
//  • Computers: straight to the product page.

import { useEffect } from 'react';
import { useParams } from 'next/navigation';

const APP_SCHEME      = 'cactusmart';         // app.json → expo.scheme
const ANDROID_PACKAGE = 'com.cactusmart.app'; // app.json → expo.android.package

export default function OpenProduct() {
  const { id } = useParams<{ id: string }>();
  const productId = /^\d+$/.test(id ?? '') ? id : '';
  const webUrl = `${typeof window === 'undefined' ? '' : window.location.origin}/product/${productId}`;

  useEffect(() => {
    if (!productId) { window.location.replace('/home'); return; }
    const ua = navigator.userAgent;
    if (/Android/i.test(ua)) {
      window.location.replace(
        `intent://cactus/${productId}#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(webUrl)};end`,
      );
      return;
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
      const fallback = setTimeout(() => window.location.replace(webUrl), 1500);
      // If the app opens, the page is hidden and the fallback is cancelled
      document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(fallback); }, { once: true });
      window.location.href = `${APP_SCHEME}://cactus/${productId}`;
      return;
    }
    window.location.replace(webUrl);
  }, [productId, webUrl]);

  return (
    <div className="max-w-md mx-auto text-center py-24">
      <p className="text-5xl mb-4">🌱</p>
      <p className="font-display text-2xl text-forest-600 dark:text-white mb-2">Opening the product…</p>
      <a href={`/product/${productId}`} className="text-sm text-forest-600 dark:text-forest-400 hover:underline">Not opening? Tap here</a>
    </div>
  );
}
