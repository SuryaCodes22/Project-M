/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "surface-container-highest": "#30353a",
        "on-tertiary-container": "#4d2b00",
        "on-primary-container": "#003751",
        "background": "#0f1418",
        "surface-container-low": "#171c20",
        "on-error": "#690005",
        "surface-tint": "#89ceff",
        "on-secondary-container": "#b0b2ff",
        "secondary-container": "#3131c0",
        "on-tertiary": "#492900",
        "surface-bright": "#353a3e",
        "inverse-primary": "#006591",
        "error": "#ffb4ab",
        "on-surface-variant": "#bec8d2",
        "tertiary-fixed-dim": "#ffb86e",
        "on-error-container": "#ffdad6",
        "surface-container-lowest": "#0a0f13",
        "on-secondary-fixed": "#07006c",
        "primary-fixed": "#c9e6ff",
        "on-background": "#dee3e9",
        "primary-container": "#0ea5e9",
        "on-primary": "#00344d",
        "tertiary": "#ffb86e",
        "outline": "#88929b",
        "secondary-fixed-dim": "#c0c1ff",
        "on-secondary": "#1000a9",
        "on-primary-fixed-variant": "#004c6e",
        "secondary-fixed": "#e1e0ff",
        "surface-container": "#1b2024",
        "on-primary-fixed": "#001e2f",
        "tertiary-container": "#de8712",
        "surface-variant": "#30353a",
        "on-tertiary-fixed": "#2c1600",
        "secondary": "#c0c1ff",
        "inverse-surface": "#dee3e9",
        "primary-fixed-dim": "#89ceff",
        "surface-dim": "#0f1418",
        "primary": "#89ceff",
        "on-tertiary-fixed-variant": "#693c00",
        "on-surface": "#dee3e9",
        "outline-variant": "#3e4850",
        "on-secondary-fixed-variant": "#2f2ebe",
        "inverse-on-surface": "#2c3135",
        "tertiary-fixed": "#ffdcbd",
        "surface-container-high": "#252b2f",
        "surface": "#0f1418",
        "error-container": "#93000a"
      },
      // Corner sizes. Kept small enough that text boxes and cards don't clip their content
      // (previously xl was 48px, larger than 2xl). Pills/avatars use rounded-full.
      borderRadius: {
        "DEFAULT": "0.5rem",
        "lg": "0.75rem",
        "xl": "1rem",
        "full": "9999px"
      },
      spacing: {
        "gutter": "24px",
        "unit": "4px",
        "sm": "1rem",
        "lg": "2.5rem",
        "xs": "0.5rem",
        "xl": "4rem",
        "md": "1.5rem",
        "container-max": "1440px"
      },
      fontFamily: {
        "h3": ["Geist", "sans-serif"],
        "body-lg": ["Geist", "sans-serif"],
        "code": ["JetBrains Mono", "monospace"],
        "label": ["Geist", "sans-serif"],
        "h1": ["Geist", "sans-serif"],
        "h2": ["Geist", "sans-serif"],
        "body-md": ["Geist", "sans-serif"]
      },
      fontSize: {
        "h3": ["24px", { "lineHeight": "1.3", "letterSpacing": "-0.02em", "fontWeight": "500" }],
        "body-lg": ["18px", { "lineHeight": "1.6", "fontWeight": "400" }],
        "code": ["14px", { "lineHeight": "1.5", "fontWeight": "400" }],
        "label": ["12px", { "lineHeight": "1", "letterSpacing": "0.05em", "fontWeight": "600" }],
        "h1": ["48px", { "lineHeight": "1.1", "letterSpacing": "-0.04em", "fontWeight": "600" }],
        "h2": ["32px", { "lineHeight": "1.2", "letterSpacing": "-0.03em", "fontWeight": "600" }],
        "body-md": ["16px", { "lineHeight": "1.6", "fontWeight": "400" }]
      }
    },
  },
  plugins: [],
}
