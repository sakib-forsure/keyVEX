/* Runs before first paint: applies the fixed full-glass level before first paint.
   Also catches the browser's install prompt early so the "Install app" button works even if the event fires before the app boots. */
(function () {
  try {
    var d = document, r = d.documentElement, s = {};
    try { s = JSON.parse(localStorage.getItem("keyvex.settings") || "{}") || {}; } catch (e) {}
    r.style.setProperty("--gl", "1"); // full glass, fixed (no slider)
    r.setAttribute("data-glass", "on");
    r.setAttribute("data-theme", "keyvex");
  } catch (e) { /* storage blocked: keep defaults */ }
  try {
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); window.__kvBip = e; });
  } catch (e) {}
})();
