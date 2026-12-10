import defaultTheme from 'tailwindcss/defaultTheme';

// Axivue density: padding, margin, gap and space run at 0.8x Tailwind's scale
// (p-4 = 0.8rem); widths and heights keep the normal scale.
const dense = Object.fromEntries(
  Object.entries(defaultTheme.spacing).map(([k, v]) => [k, v.endsWith('rem') ? `${+(parseFloat(v) * 0.8).toFixed(3)}rem` : v]),
);

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      padding: dense,
      margin: dense,
      gap: dense,
      space: dense,
      // Axivue palette. Dark mode re-maps these in src/styles/axivue-dark.css.
      colors: {
        ivory:      '#F3F6F6',
        ink:        '#0F1720',
        body:       '#556070',
        gray:       { 500: '#5C6776' },
        teal: {
          DEFAULT:  '#16705f',
          50:       '#f0faf8',
          100:      '#e8f5f2',
          200:      '#b2d8d0',
          300:      '#8fcbc0',
          400:      '#4fa696',
          500:      '#2a9483',
          600:      '#1f8874',
          700:      '#16705f',
          800:      '#155f53',
          900:      '#0f4a41',
        },
        iris:       { 50: '#f3f3fc', 100: '#e7e8f8', 200: '#cbcdef', 600: '#5b5fc7', 700: '#4a4eaa', 800: '#3c3f88' },
        terracotta: { DEFAULT: '#b4532f', 300: '#F0A583', 700: '#a3502f' },
        sage:       { DEFAULT: '#137436', 300: '#6ee7b7', 700: '#166534' },
        amber:      { DEFAULT: '#c2410c', 300: '#fdba74', 500: '#f59e0b', 700: '#c2410c', 800: '#9a3412' },
        coral:      { DEFAULT: '#dc2626', 300: '#fca5a5', 700: '#b91c1c' },
        night:      '#0D1117',
        charcoal:   '#161B22',
        'brand-blue': { DEFAULT: '#2563EB', 300: '#93C5FD', 700: '#1E40AF' },
      },
      fontFamily: {
        heading: ['Geist', ...defaultTheme.fontFamily.sans],
        body:    ['Geist', ...defaultTheme.fontFamily.sans],
        sans:    ['Geist', ...defaultTheme.fontFamily.sans],
        mono:    ['"Geist Mono"', ...defaultTheme.fontFamily.mono],
      },
      fontSize: {
        xs:    ['11px', '16px'],
        sm:    ['12px', '18px'],
        base:  ['14px', '20px'],
        lg:    ['16px', '22px'],
        xl:    ['18px', '24px'],
        '2xl': ['20px', { lineHeight: '26px', letterSpacing: '-0.01em' }],
        '3xl': ['22px', { lineHeight: '28px', letterSpacing: '-0.015em' }],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(16, 24, 32, .04), 0 4px 12px rgba(16, 24, 32, .05)',
        pop:  '0 8px 24px rgba(16, 24, 32, .1), 0 2px 6px rgba(16, 24, 32, .06)',
        glow: '0 6px 20px rgba(15, 118, 110, .2)',
      },
      borderRadius: {
        lg:    '8px',
        xl:    '10px',
        '2xl': '12px',
        '3xl': '16px',
      },
    },
  },
  plugins: [],
}
