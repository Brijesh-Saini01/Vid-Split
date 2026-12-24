export const WEB_THEMES = [
  { id: "light", label: "Daylight", isDark: false, swatch: "#18b7a5", bgSwatch: "#f6fbff" },
  { id: "dark", label: "Midnight", isDark: true, swatch: "#18b7a5", bgSwatch: "#0b1220" },
  { id: "ocean", label: "Ocean", isDark: true, swatch: "#38bdf8", bgSwatch: "#061428" },
  { id: "violet", label: "Violet", isDark: true, swatch: "#a78bfa", bgSwatch: "#110b22" },
  { id: "sunset", label: "Sunset", isDark: true, swatch: "#fb923c", bgSwatch: "#1a0f12" },
  { id: "emerald", label: "Emerald", isDark: true, swatch: "#34d399", bgSwatch: "#061a14" },
];

export function applyWebTheme(themeId) {
  const found = WEB_THEMES.find((item) => item.id === themeId) || WEB_THEMES[0];
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", found.isDark);
    document.documentElement.setAttribute("data-theme", found.id);
  }
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("vidsplit-theme", found.id);
  }
  return found;
}
