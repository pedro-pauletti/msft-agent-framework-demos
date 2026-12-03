export const themePreferenceKey = "zava-dojo-theme";

export const initializeTheme = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(themePreferenceKey)}); }
  catch (error) { console.warn("Dojo theme preference unavailable", error); }
  const dark = preference === "dark" || (preference !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
})();`;
