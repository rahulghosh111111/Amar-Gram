// next.config.mjs
// The browser only ever talks to this Next.js server. Requests to /api/* and
// /images/* are forwarded (proxied) to the Express backend, so cookies stay
// first-party and no CORS setup is needed.

// BACKEND_URL is set by scripts/next.mjs from backend/.env (http://localhost:<PORT>).
// When the website is hosted online, set BACKEND_URL in the hosting dashboard instead.
const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:3000').replace(/\/$/, '');

/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      { source: '/api/:path*',    destination: `${BACKEND_URL}/api/:path*` },
      // Images uploaded without Vercel Blob are served by Express from backend/public/images
      { source: '/images/:path*', destination: `${BACKEND_URL}/images/:path*` },
    ];
  },
  async redirects() {
    return [
      { source: '/',           destination: '/home',               permanent: false },
      // Auctions and bids were removed: old links go to the nearest page
      { source: '/my-bids',    destination: '/profile',            permanent: false },
      { source: '/auctions',   destination: '/categories',         permanent: false },
      { source: '/my-orders',  destination: '/profile',            permanent: false },
      // Product pages moved from /cactus/:id when the shop became Pushpayan Nursery
      { source: '/cactus/:id', destination: '/product/:id',        permanent: true  },
    ];
  },
};

export default nextConfig;
