/**
 * faturl-theme.js
 * Responsibility : Sync theme with the React app's localStorage preference and inject toggle button
 * Dependencies   : Reads "faturl-theme" key from localStorage (Zustand persist format)
 */

(function () {
  var STORAGE_KEY = "faturl-theme";
  var SUN_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  var MOON_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  function getStoredTheme() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.state && parsed.state.theme) {
        return parsed.state.theme;
      }
    } catch (e) {
      /* localStorage unavailable or malformed */
    }
    return null;
  }

  function setStoredTheme(theme) {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
      data.state.theme = theme;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      /* localStorage unavailable */
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }

  function getCurrentTheme() {
    return document.documentElement.getAttribute("data-theme") || "dark";
  }

  function updateToggleIcon(btn, theme) {
    btn.innerHTML = theme === "dark" ? SUN_SVG : MOON_SVG;
    btn.setAttribute(
      "aria-label",
      theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
    );
  }

  var stored = getStoredTheme();
  var initial = stored || "dark";
  applyTheme(initial);

  document.addEventListener("DOMContentLoaded", function () {
    var header = document.getElementById("kc-header");
    if (!header) return;

    header.style.position = "relative";

    var btn = document.createElement("button");
    btn.id = "faturl-theme-toggle";
    btn.type = "button";
    updateToggleIcon(btn, getCurrentTheme());

    btn.addEventListener("click", function () {
      var next = getCurrentTheme() === "dark" ? "light" : "dark";
      applyTheme(next);
      setStoredTheme(next);
      updateToggleIcon(btn, next);
    });

    header.appendChild(btn);
  });
})();
