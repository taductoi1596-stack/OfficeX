/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        talos: {
          bg: '#090d16',
          surface: '#111827',
          card: '#161f33',
          border: 'rgba(148,163,184,0.16)',
          blue: '#3b82f6',
          indigo: '#6366f1',
          green: '#10b981',
          orange: '#f97316',
          purple: '#a855f7',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
