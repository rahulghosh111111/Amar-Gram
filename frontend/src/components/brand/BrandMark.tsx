// The Pushpayan flower mark in a round off-white badge, so it reads well on
// the dark green navigation bar, on light pages and in dark mode.
// The image is public/brand/pushpayan-mark.png (cut from the official logo).
import { cn } from '../../utils/cn';

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex flex-shrink-0 items-center justify-center rounded-full bg-alabaster shadow-sm ring-1 ring-black/5', className)}
      style={{ width: size, height: size, padding: Math.round(size * 0.1) }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/pushpayan-mark.png" alt="Pushpayan Nursery" width={size} height={size} className="h-full w-full object-contain" />
    </span>
  );
}
