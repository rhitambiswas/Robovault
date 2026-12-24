/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'sans-serif'],
      },
      colors: {
        navy: {
          50: '#F3F6FB',
          100: '#E6ECF6',
          200: '#C9D6EB',
          300: '#A2B6D8',
          400: '#718FBF',
          500: '#4C6CA3',
          600: '#345286',
          700: '#243E6C',
          800: '#162C52',
          900: '#0B1B3A',
          950: '#071228',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 10px 28px -14px rgba(16, 24, 40, 0.12)',
        lift: '0 2px 4px rgba(16, 24, 40, 0.04), 0 22px 44px -18px rgba(16, 24, 40, 0.22)',
        soft: '0 1px 2px rgba(16, 24, 40, 0.05)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
      keyframes: {
        scanline: {
          '0%, 100%': { top: '8%' },
          '50%': { top: '90%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        scanline: 'scanline 2.6s ease-in-out infinite',
        float: 'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
