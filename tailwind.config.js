/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B0F19',
        surf: '#111827',
        surf2: '#1F2937',
        bd: '#1F2937',
        tx: '#F9FAFB',
        tx2: '#9CA3AF',
        acc: '#8B5CF6',
        ok: '#10B981',
        cyan: '#06B6D4',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        card: '20px',
        inner: '14px',
        btn: '10px',
      },
      spacing: {
        gap: '16px',
      },
    },
  },
  plugins: [],
};
