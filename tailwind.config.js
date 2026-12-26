/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#061224',
          900: '#0B1F3A',
          800: '#102A43',
          700: '#1A3A5C',
          600: '#244B73',
          500: '#316292',
          100: '#E8EFF6',
          50: '#F4F7FB',
        },
        brand: {
          blue: '#1D4ED8',
          steel: '#334E68',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(11, 31, 58, 0.06), 0 1px 2px rgba(11, 31, 58, 0.04)',
        elevated: '0 10px 25px -5px rgba(11, 31, 58, 0.12), 0 4px 10px -2px rgba(11, 31, 58, 0.06)',
      },
    },
  },
  plugins: [],
};
