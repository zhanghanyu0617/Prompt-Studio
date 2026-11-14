/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'PingFang SC',
          'Hiragino Sans GB',
          'Microsoft YaHei',
          'Apple Color Emoji',
          'Segoe UI Emoji',
          'Noto Color Emoji',
          'sans-serif',
        ],
      },
      colors: {
        ink: {
          DEFAULT: '#0a0a0a',
          soft: '#52525b',
          muted: '#a1a1aa',
          faint: '#f4f4f5',
        },
      },
      keyframes: {
        aurora: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(4%, -6%) scale(1.08)' },
          '66%': { transform: 'translate(-5%, 4%) scale(0.95)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
        'border-beam': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        'blob': {
          '0%, 100%': { borderRadius: '42% 58% 60% 40% / 45% 40% 60% 55%' },
          '50%': { borderRadius: '60% 40% 45% 55% / 55% 60% 40% 45%' },
        },
      },
      animation: {
        aurora: 'aurora 16s ease-in-out infinite',
        float: 'float 6s ease-in-out infinite',
        shimmer: 'shimmer 2.5s linear infinite',
        'fade-up': 'fade-up .6s cubic-bezier(.22,1,.36,1) both',
        'pulse-soft': 'pulse-soft 3s ease-in-out infinite',
        'border-beam': 'border-beam 2.5s ease-in-out infinite',
        blob: 'blob 12s ease-in-out infinite',
        'spin-slow': 'spin 1.2s linear infinite',
      },
    },
  },
  plugins: [],
}
