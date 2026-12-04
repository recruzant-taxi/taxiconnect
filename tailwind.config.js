/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './lib/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0B3A8F', dark: '#082B6B', light: '#E8F0FE' },
        accent: { DEFAULT: '#FFC107', dark: '#E0A800' },
        surface: '#F1F3F8',
      },
    },
  },
  plugins: [],
};
