import { h, svg } from "../dom.js";
import { BRAND_SVG, BRAND_COLORS } from "../../data/brands.js";
export function avatar(name, size = "md", img = "") {
  const key = String(name || "").trim().toLowerCase();
  if (img && /^data:image\//.test(img)) {
    const el = h("div", { class: `avatar ${size} has-img` });
    el.append(h("img", { src: img, alt: "", class: "avatar-img" }));
    return el;
  }
  const brand = BRAND_SVG[key];
  if (brand) {
    const el = h("div", { class: `avatar ${size}`, style: { background: brand.bg } });
    el.append(svg(brand.svg, { cls: "brand" }));
    return el;
  }
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  if (BRAND_COLORS[key]) return h("div", { class: `avatar ${size}`, style: { background: BRAND_COLORS[key] } }, letter);
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 360;
  return h("div", { class: `avatar ${size}`, style: { background: `linear-gradient(135deg,hsl(${hash},72%,48%),hsl(${(hash + 45) % 360},70%,32%))` } }, letter);
}
