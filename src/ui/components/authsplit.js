import { h } from "../dom.js";
import { brand } from "./brand.js";

const LOCK_SVG = `<svg class="auth-lock" viewBox="0 0 320 320" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="kv-lock-glass" x1="60" y1="40" x2="270" y2="300">
      <stop stop-color="#ffffff" stop-opacity=".62"/><stop offset=".42" stop-color="#62c0ff" stop-opacity=".34"/><stop offset="1" stop-color="#1951fc" stop-opacity=".42"/>
    </linearGradient>
    <linearGradient id="kv-lock-rim" x1="70" y1="30" x2="260" y2="300">
      <stop stop-color="#ffffff"/><stop offset=".5" stop-color="#9fd8ff"/><stop offset="1" stop-color="#3781fc"/>
    </linearGradient>
  </defs>
  <path d="M104 142v-34c0-34 25-58 56-58s56 24 56 58v34" stroke="url(#kv-lock-rim)" stroke-width="25" stroke-linecap="round"/>
  <path d="M104 142v-34c0-34 25-58 56-58s56 24 56 58v34" stroke="white" stroke-opacity=".35" stroke-width="7" stroke-linecap="round"/>
  <rect x="62" y="132" width="196" height="150" rx="38" fill="url(#kv-lock-glass)" stroke="url(#kv-lock-rim)" stroke-width="3"/>
  <path d="M82 154c34-14 92-18 156-4" stroke="white" stroke-opacity=".65" stroke-width="5" stroke-linecap="round"/>
  <circle cx="160" cy="194" r="24" fill="#03195b" fill-opacity=".72" stroke="white" stroke-opacity=".8" stroke-width="3"/>
  <path d="M160 210v34" stroke="white" stroke-width="13" stroke-linecap="round"/>
  <path d="M224 226l42 15v34c0 29-18 49-42 60-24-11-42-31-42-60v-34l42-15Z" fill="rgba(255,255,255,.20)" stroke="white" stroke-opacity=".75" stroke-width="3"/>
  <path d="M208 278l12 12 24-27" stroke="white" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M58 112l5 14 14 5-14 5-5 14-5-14-14-5 14-5 5-14Z" fill="#cbe9fd"/>
  <circle cx="266" cy="104" r="5" fill="#cbe9fd"/><circle cx="44" cy="218" r="4" fill="#9fd8ff"/>
</svg>`;

/**
 * Shared auth shell. Phone keeps the centred brand + card layout;
 * PC (min-width 900px) shows the split design: brand top-left, glass
 * padlock centre, slogan bottom-left, form card on the right.
 */
export function authShell({ brandNode, card, switchNode }) {
  return h("main", { class: "screen center auth auth-split" },
    h("aside", { class: "auth-hero rise", "aria-hidden": "true" },
      h("div", { class: "auth-hero-brand" }, brand({ size: "sm", slogan: false })),
      h("div", { class: "auth-hero-visual", html: LOCK_SVG }),
      h("p", { class: "auth-hero-slogan" }, "Keep your ", h("span", null, "life safe."))
    ),
    h("div", { class: "auth-main" }, brandNode, card, switchNode)
  );
}
