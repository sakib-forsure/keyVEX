/**
 * Generates the installable-app assets into /public from the one KeyVEX logo:
 *   public/icons/icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
 *   (+ the root defaults icon.svg / favicon.svg / icon-*.png / apple-touch-icon.png used before JS runs)
 * Run:  node scripts/gen-icons.mjs      (needs Playwright's Chromium — only for a one-off PNG render)
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { logoSvg } from "../src/ui/logo.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PUB = new URL("../public/", import.meta.url).pathname;

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

const dir = `${PUB}icons/`;
mkdirSync(dir, { recursive: true });
const round = logoSvg({ id: "a" });
writeFileSync(dir + "icon.svg", round);
writeFileSync(dir + "icon-192.png", await png(round, 192));
writeFileSync(dir + "icon-512.png", await png(round, 512));
writeFileSync(dir + "icon-maskable-512.png", await png(logoSvg({ id: "m", rounded: false, scale: 0.78 }), 512));
writeFileSync(dir + "apple-touch-icon.png", await png(logoSvg({ id: "t", rounded: false }), 180));
writeFileSync(PUB + "icon.svg", round);
writeFileSync(PUB + "favicon.svg", round);
for (const f of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) writeFileSync(PUB + f, readFileSync(dir + f));
await browser.close();
console.log("icons generated");
