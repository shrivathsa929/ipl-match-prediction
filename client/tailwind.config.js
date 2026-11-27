/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        cricket: {
          dark: '#080C15',
          card: '#0F172A',
          cardHover: '#1E293B',
          border: '#1E293B',
          gold: '#F59E0B',
          goldLight: '#FBBF24',
          blue: '#0284C7',
          blueLight: '#38BDF8',
          accent: '#06B6D4',
          neon: '#10B981'
        }
      },
      boxShadow: {
        'glow-gold': '0 0 20px -5px rgba(245, 158, 11, 0.3)',
        'glow-blue': '0 0 20px -5px rgba(56, 189, 248, 0.3)',
        'glow-green': '0 0 20px -5px rgba(16, 185, 129, 0.3)'
      }
    },
  },
  plugins: [],
}
