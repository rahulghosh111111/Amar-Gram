import type { Config } from 'tailwindcss';

// Pushpayan Nursery brand colours
//   forest-600      #1E4D3B  Deep Forest Green  — navigation bar, main headings, primary buttons
//   terracotta-500  #C86D51  Warm Terracotta    — Buy Now / Pay buttons, sale badges, prices
//   mint            #D1FAE5  Mint green         — page background
//   alabaster       #F8F9F6  Soft off-white     — behind the logo
//   sage            #E8EFEA  Sage Tint          — product cards, review boxes, category banners
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans:    ['var(--font-dm-sans)', 'DM Sans', 'sans-serif'],
        display: ['var(--font-dm-serif)', 'DM Serif Display', 'serif'],
      },
      colors: {
        forest: {
          50:  '#E8EFEA',
          100: '#D3E3D8',
          200: '#A8C9B5',
          300: '#79AB90',
          400: '#4E8C6F',
          500: '#2F6C53',
          600: '#1E4D3B',
          700: '#193F31',
          800: '#143327',
          900: '#0F271E',
          950: '#0A1B15',
        },
        terracotta: {
          50:  '#FBF2EF',
          100: '#F6E2DA',
          200: '#ECC3B4',
          300: '#E0A089',
          400: '#D4846A',
          500: '#C86D51',
          600: '#B0583D',
          700: '#8F4632',
          800: '#6E3728',
          900: '#4F281E',
          950: '#2E1711',
        },
        mint:      '#D1FAE5',
        alabaster: '#F8F9F6',
        sage:      '#E8EFEA',
      },
      borderRadius: { xl: '16px' },
    },
  },
  plugins: [],
};

export default config;
