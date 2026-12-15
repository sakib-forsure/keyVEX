import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8");

describe("grouped list scrolling & performance (CSS guards)", () => {
  it("the groups container is the single scroll area on desktop", () => {
    expect(css).toMatch(/@media \(min-width: 960px\) \{\s*\.groups \{[^}]*overflow-y: auto/);
  });
  it("rows inside a group never become their own nested scrollers", () => {
    expect(css).toMatch(/\.groups \.entries, \.groups \.group-body \{[^}]*overflow: visible/);
  });
  it("groups and rows do not use per-element backdrop blur (hundreds of blurred layers cause jank)", () => {
    expect(css).toMatch(/\.groups \.group, \.groups \.entry[^{]*\{\s*-webkit-backdrop-filter: none; backdrop-filter: none;/);
  });
  it("off-screen groups skip layout and paint work", () => {
    expect(css).toMatch(/\.groups \.group \{ content-visibility: auto/);
  });
});
