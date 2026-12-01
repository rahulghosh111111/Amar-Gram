'use client';

// src/components/home/AdSlides.tsx
// The home page's sliding banners. Sellers' paid ads come first (highest
// monthly price first), followed by Amar Gram's own category banners.
// Clicking a slide opens that category's products (paid ads are at the top
// of the list there too).

import { useEffect, useMemo, useState } from 'react';
import { jsonFetch } from '../../utils/http';
import { formatPrice } from '../../utils/money';
import { categoryEmoji } from '../../utils/categoryEmoji';
import { cn } from '../../utils/cn';
import type { Category } from '../../types';

interface AdSlide {
  adId: number; cactusId: number; name: string; nameBn: string | null; headline: string | null;
  price: number; packSize: string | null; categoryId: number; categoryName: string; shopName: string | null; imageUrl: string | null;
}

interface Slide {
  key: string; categoryId: number; categoryName: string;
  kicker: string; title: string; subtitle: string; cta: string;
  imageUrl?: string | null; emoji: string; sponsored: boolean; theme: string;
}

// Amar Gram's own banners (shown after the paid ads)
const HOUSE: { category: string; title: string; subtitle: string }[] = [
  { category: 'Fresh Vegetables',            title: 'Fresh vegetables, every morning', subtitle: 'টাটকা সবজি · straight from local farms' },
  { category: 'Fresh Fruits',                title: 'Seasonal fruits',                 subtitle: 'মরসুমি ফল · sweet, ripe and fresh' },
  { category: 'Rice, Grains & Cereals',      title: 'Gobindobhog, Basmati & more',     subtitle: 'চাল · the rice your kitchen needs' },
  { category: 'Dairy & Eggs',                title: 'Milk, paneer, curd & eggs',       subtitle: 'দুধ ও ডিম · delivered fresh' },
  { category: 'Spices, Masala & Seasonings', title: 'Spices for every dish',           subtitle: 'মশলা · whole, ground and blended' },
  { category: 'Snacks & Namkeen',            title: 'Snacks & namkeen',                subtitle: 'চানাচুর থেকে বিস্কুট · for every tea time' },
];

const THEMES = [
  'from-forest-600 to-terracotta-500',
  'from-terracotta-500 to-amber-500',
  'from-amber-600 to-forest-500',
  'from-forest-700 to-forest-500',
];

export function AdSlides({ categories, onPick }: { categories: Category[]; onPick: (categoryId: number) => void }) {
  const [ads, setAds] = useState<AdSlide[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => { jsonFetch<AdSlide[]>('/api/ads/slides').then(setAds).catch(() => setAds([])); }, []);

  const slides = useMemo<Slide[]>(() => {
    const paid: Slide[] = ads.map((a, i) => ({
      key: `ad-${a.adId}`, categoryId: a.categoryId, categoryName: a.categoryName, sponsored: true,
      kicker: `Sponsored${a.shopName ? ` · ${a.shopName}` : ''}`,
      title: a.headline || a.name,
      subtitle: [a.headline ? a.name : a.nameBn, a.packSize, formatPrice(a.price)].filter(Boolean).join(' · '),
      cta: `Shop ${a.categoryName}`, imageUrl: a.imageUrl, emoji: categoryEmoji(a.categoryName, a.name),
      theme: THEMES[i % THEMES.length],
    }));
    const house: Slide[] = HOUSE.flatMap((h, i) => {
      const cat = categories.find(c => c.name === h.category);
      return cat ? [{
        key: `house-${cat.id}`, categoryId: cat.id, categoryName: cat.name, sponsored: false,
        kicker: cat.nameBn ? `Amar Gram · ${cat.nameBn}` : 'Amar Gram', title: h.title, subtitle: h.subtitle,
        cta: `Shop ${cat.name}`, emoji: categoryEmoji(cat.name), theme: THEMES[(i + paid.length) % THEMES.length],
      }] : [];
    });
    return [...paid, ...house];
  }, [ads, categories]);

  // Auto-advance every 5 seconds (paused while the mouse is over it)
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setInterval(() => setIndex(i => (i + 1) % slides.length), 5000);
    return () => clearInterval(t);
  }, [paused, slides.length]);
  useEffect(() => { if (index >= slides.length) setIndex(0); }, [slides.length, index]);

  if (!slides.length) return null;
  const go = (d: number) => setIndex(i => (i + d + slides.length) % slides.length);

  return (
    <section aria-roledescription="carousel" aria-label="Offers and featured products" className="relative mb-6"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="overflow-hidden rounded-2xl">
        <div className="flex transition-transform duration-500 ease-out" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((s, i) => (
            <button key={s.key} type="button" onClick={() => onPick(s.categoryId)} aria-hidden={i !== index} tabIndex={i === index ? 0 : -1}
              className={cn('relative w-full flex-shrink-0 text-left bg-gradient-to-r text-white', s.theme)}>
              <div className="flex items-center gap-4 sm:gap-8 px-5 sm:px-10 py-5 sm:py-6 min-h-[140px] sm:min-h-[170px]">
                <div className="flex-1 min-w-0">
                  <p className={cn('inline-flex text-[10px] sm:text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded',
                    s.sponsored ? 'bg-amber-300 text-amber-950' : 'bg-white/20')}>{s.kicker}</p>
                  <h2 className="mt-2 text-xl sm:text-3xl font-extrabold leading-tight line-clamp-2">{s.title}</h2>
                  <p className="mt-1 text-sm sm:text-base text-white/85 line-clamp-1">{s.subtitle}</p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold bg-cream text-forest-700 px-3.5 py-1.5 rounded-full">
                    {s.cta} <span aria-hidden>→</span>
                  </span>
                </div>
                <div className="w-24 h-24 sm:w-36 sm:h-36 flex-shrink-0 rounded-2xl bg-white/15 flex items-center justify-center overflow-hidden">
                  {s.imageUrl
                    ? <img src={s.imageUrl} alt="" className="w-full h-full object-cover" />
                    : <span className="text-6xl sm:text-8xl drop-shadow">{s.emoji}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {slides.length > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous slide"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/25 hover:bg-black/40 text-white hidden sm:flex items-center justify-center">‹</button>
          <button type="button" onClick={() => go(1)} aria-label="Next slide"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/25 hover:bg-black/40 text-white hidden sm:flex items-center justify-center">›</button>
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex gap-1.5">
            {slides.map((s, i) => (
              <button key={s.key} type="button" onClick={() => setIndex(i)} aria-label={`Slide ${i + 1}`}
                className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-5 bg-cream' : 'w-1.5 bg-white/50')} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
