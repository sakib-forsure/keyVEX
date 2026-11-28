/* Runs before first paint: applies the saved glass slider so a refresh never flashes default values.
   Also catches the browser's install prompt early so the "Install app" button works even if the event fires before the app boots. */
(function () {
  try {
    var d = document, r = d.documentElement, s = {};
    try { s = JSON.parse(localStorage.getItem("keyvex.settings") || "{}") || {}; } catch (e) {}
    function pct(v, def) { v = (v == null || isNaN(+v)) ? def : +v; return Math.min(100, Math.max(0, v)); }
    var own = null; try { own = localStorage.getItem("keyvex.glass"); } catch (e) {}
    var gl = pct(own != null ? own : s.glass, 60);
    r.style.setProperty("--gl", String(gl / 100));
    r.setAttribute("data-glass", gl === 0 ? "off" : "on");
    r.setAttribute("data-theme", "keyvex");
  } catch (e) { /* storage blocked: keep defaults */ }
  try {
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); window.__kvBip = e; });
  } catch (e) {}
})();
