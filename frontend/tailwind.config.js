/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: {
    extend: {
      colors: {
        party: { 50: '#fff8e6', 100: '#ffefc2', 300: '#ffd25e', 400: '#ffc12e', 500: '#ffad0a', 600: '#e08a00' },
        sky2: { 400: '#4cc9f0', 500: '#2bb3e6' },
        grape: { 500: '#7b5cff', 600: '#6643f5', 700: '#4f2fd6' },
      },
      fontFamily: { sans: ['"PingFang TC"', '"Noto Sans TC"', 'system-ui', 'sans-serif'] },
      keyframes: {
        'pop-in': {
          '0%': { transform: 'scale(0.7)', opacity: '0' },
          '60%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        bob: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        tap: { '0%,100%': { transform: 'scale(1)' }, '40%': { transform: 'scale(0.86)' } },
        tilt: { '0%,100%': { transform: 'rotate(-14deg)' }, '50%': { transform: 'rotate(14deg)' } },
        swing: { '0%,100%': { transform: 'rotate(-40deg)' }, '35%': { transform: 'rotate(50deg)' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-10px)' }, '75%': { transform: 'translateX(10px)' } },
      },
      animation: {
        'pop-in': 'pop-in 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
        bob: 'bob 1.6s ease-in-out infinite',
        tap: 'tap 0.5s ease-in-out infinite',
        tilt: 'tilt 1.6s ease-in-out infinite',
        swing: 'swing 0.9s ease-in-out infinite',
        shake: 'shake 0.25s linear infinite',
      },
    },
  },
  plugins: [],
}
