import { h, svg } from "../dom.js";
import { resolveBrand } from "../../data/brands.js";
import { faviconHost } from "../../core/entryTypes.js";
import { getSettings } from "../settings.js";

/**
 * Round service logo. Resolution order:
 *   1. offline brand glyph (BRAND_SVG)                              ┐ resolveBrand()
 *   2. provider-specific predefined logo (developer platforms)      ┘ never touches the network
 *   3. the website's own favicon — only for a valid public https host the user typed, only when "Show website icons"
 *      is on, requested straight from that host (no proxy, no query, no vault data, no referrer)
 *   4. a letter on a gradient (always rendered first, so a missing/slow/blocked favicon just leaves this in place)
 *
 * A favicon can fail in any way (offline, 404, blocked by CSP, tracking pixel) without any effect other than the
 * letter staying visible: this function never throws and nothing here is involved in saving an entry.
 *
 * @param {string} name
 * @param {"sm"|"md"|"lg"} [size]
 * @param {{ website?: string, providerId?: string, favicon?: boolean }} [opts]
 */
export function avatar(name, size = "md", opts = {}) {
  const key = String(name || "").trim().toLowerCase();
  let brand = null;
  try { brand = resolveBrand(key, opts.providerId); } catch { brand = null; }
  if (brand) {
    const el = h("div", { class: `avatar ${size}`, style: { background: brand.bg } });
    el.append(svg(brand.svg, { cls: "brand" }));
    return el;
  }

  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 360;
  const hue = 205 + (hash % 35);
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const el = h("div", {
    class: `avatar ${size}`,
    style: { background: `linear-gradient(135deg,hsl(${hue},72%,46%),hsl(${(hue + 14) % 360},70%,30%))` }
  }, h("span", { class: "ini" }, letter));

  try {
    if (opts.favicon !== false && getSettings().favicons !== false) {
      const host = faviconHost(opts.website);
      if (host && typeof Image !== "undefined") {
        const img = h("img", {
          class: "fav", alt: "", width: "32", height: "32", loading: "lazy", decoding: "async",
          referrerpolicy: "no-referrer", draggable: "false"
        });
        img.addEventListener("load", () => {
          if (img.naturalWidth > 1 && img.naturalHeight > 1) el.classList.add("has-fav"); else img.remove();
        }, { once: true });
        img.addEventListener("error", () => img.remove(), { once: true });
        img.src = `https://${host}/favicon.ico`;
        el.append(img);
      }
    }
  } catch { /* the letter stays */ }
  return el;
}

/** Avatar for a stored record: API records can carry a provider template id; passwords/API records may have a website. */
export function entryAvatar(e, size = "md") {
  if (e?.type === "env") return avatar(e.project || e.service, size, { favicon: false });
  return avatar(e?.service, size, { website: e?.website, providerId: e?.providerId });
}
