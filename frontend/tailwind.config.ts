import type { Config } from 'tailwindcss';

// Amar Gram brand colours (taken from the logo's orange)
// The main scale is still called "forest" so every class in the code keeps working.
//   forest-600      #B4532A  Village Orange     — navigation bar, main headings, primary buttons
//   terracotta-500  #C24A35  Brick Red          — Buy Now / Pay buttons, sale badges, prices
//   mint            #FFF4EA  Warm Cream         — page background
//   alabaster       #FBF8F2  Soft off-white     — behind the logo
//   sage            #FBEDE3  Peach Tint         — product cards, review boxes, category banners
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
          50:  '#FDF1EA',
          100: '#FADFCF',
          200: '#F3BE9F',
          300: '#E99A6E',
          400: '#DD7C48',
          500: '#CC6533',
          600: '#B4532A',
          700: '#934323',
          800: '#73351D',
          900: '#552817',
          950: '#331810',
        },
        terracotta: {
          50:  '#FCEFEC',
          100: '#F8DCD6',
          200: '#EFB7AB',
          300: '#E38E7D',
          400: '#D56A57',
          500: '#C24A35',
          600: '#A63B29',
          700: '#862F21',
          800: '#66241A',
          900: '#481A13',
          950: '#2A0F0B',
        },
        mint:      '#FFF4EA',
        alabaster: '#FBF8F2',
        sage:      '#FBEDE3',
      },
      borderRadius: { xl: '16px' },
    },
  },
  plugins: [],
};

export default config;
