/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // All brand colours come from CSS variables in src/index.css (taken from clinic.staysmiledentalcare.com),
        // so the website, dashboard and PDFs can be re-themed in one place.
        brand: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((k) => [k, `rgb(var(--brand-${k}) / <alpha-value>)`])),
        success: { DEFAULT: 'rgb(var(--success) / <alpha-value>)', light: 'rgb(var(--success-light) / <alpha-value>)' },
        warn: { DEFAULT: 'rgb(var(--warn) / <alpha-value>)', light: 'rgb(var(--warn-light) / <alpha-value>)' },
        danger: { DEFAULT: 'rgb(var(--danger) / <alpha-value>)', light: 'rgb(var(--danger-light) / <alpha-value>)' },
        line: 'rgb(var(--border) / <alpha-value>)',
        page: 'rgb(var(--bg) / <alpha-value>)',
        sky: { 50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1' },
        mint: { 50: '#f0fdf6', 100: '#dcfce9', 200: '#bbf7d4', 300: '#86efb2' },
        ink: { DEFAULT: 'rgb(var(--text) / <alpha-value>)', soft: 'rgb(var(--text-soft) / <alpha-value>)', muted: 'rgb(var(--muted) / <alpha-value>)' },
      },
      fontFamily: {
        // Same type as the reference site: the system UI font.
        display: ['"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
        sans: ['"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 10px 30px -12px rgba(22, 119, 201, 0.22)',
        card: 'var(--shadow)',
        glow: '0 8px 22px -10px rgba(22, 119, 201, 0.55)',
      },
      borderRadius: { '4xl': '2rem' },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(16px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
      },
      animation: { 'fade-up': 'fade-up .6s ease-out both', float: 'float 6s ease-in-out infinite' },
    },
  },
  plugins: [],
};
