/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
    "./lib/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#0b1220",
        mist: "#f6fbff",
        aqua: "rgb(var(--vs-accent-rgb) / <alpha-value>)",
        gold: "rgb(var(--vs-gold-rgb) / <alpha-value>)",
      },
      boxShadow: {
        soft: "0 24px 70px rgba(11, 18, 32, 0.12)",
      },
    },
  },
  plugins: [],
};
