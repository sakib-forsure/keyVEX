import { describe, it, expect } from "vitest";
import {
  parseEnv, serializeEnv, varsOf, inspectEnv, setVar, addVar, deleteVar, findDuplicates, resolveDuplicate, resolveDuplicates,
  buildEnv, isValidEnvKey, looksLikeEnvFilename, cleanFilename, EnvError
} from "../src/core/env.js";
import { checkEntryFits, MAX_PLAINTEXT_BYTES, sealedB64Length, MAX_SEALED_B64 } from "../src/core/entryTypes.js";

const FILE = `# Production settings
NODE_ENV=production

export API_URL = "https://api.example.com"  # public
DB_URL='postgres://user:p@ss#word@host/db'
PRIVATE_KEY="-----BEGIN KEY-----
line two
-----END KEY-----"
ESCAPED="a\\nb"
EMPTY=
TOKEN=abc#notacomment other # real comment
not a valid line
`;

describe(".env parser (client-side, lossless)", () => {
  it("round-trips ANY input byte for byte: comments, blank lines, quotes, multiline, CRLF, BOM, invalid lines", () => {
    expect(serializeEnv(parseEnv(FILE))).toBe(FILE);
    const pieces = ["A=1", "# c", "", "export B='x y'", 'C="a\\nb"', 'D="multi\nline"', "E = spaced  # tail", "  F=  ", "bad line", "G=`bt`", 'H="unterminated', "I=a#b", "\r\n", "\n", "\r", "K=\"q\" junk", "=nokey", "L=ü€", "\ufeffM=1"];
    let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 3000; i++) {
      let s = "";
      for (let j = rnd(9); j > 0; j--) s += pieces[rnd(pieces.length)] + ["", "\n", "\r\n"][rnd(3)];
      expect(serializeEnv(parseEnv(s))).toBe(s);
    }
  });

  it("parses keys and decoded values (quotes, escapes, multiline, inline comments)", () => {
    const v = Object.fromEntries(varsOf(parseEnv(FILE)).map((x) => [x.key, x]));
    expect(v.NODE_ENV.value).toBe("production");
    expect(v.API_URL.value).toBe("https://api.example.com");
    expect(v.API_URL.exported).toBe(true);
    expect(v.API_URL.comment).toBe("public");
    expect(v.DB_URL.value).toBe("postgres://user:p@ss#word@host/db");
    expect(v.PRIVATE_KEY.value).toBe("-----BEGIN KEY-----\nline two\n-----END KEY-----");
    expect(v.PRIVATE_KEY.multiline).toBe(true);
    expect(v.ESCAPED.value).toBe("a\nb");
    expect(v.EMPTY.value).toBe("");
    expect(v.TOKEN.value).toBe("abc#notacomment other");
    expect(parseEnv(FILE).invalid).toBe(1);
  });

  it("editing one variable leaves every other byte untouched", () => {
    const out = setVar(FILE, 1, { value: "https://new.example.com" });
    expect(out).toBe(FILE.replace('"https://api.example.com"', '"https://new.example.com"'));
    const out2 = setVar(FILE, 0, { value: "development" });
    expect(out2).toBe(FILE.replace("NODE_ENV=production", "NODE_ENV=development"));
  });

  it("values round-trip through every quoting style, including awkward characters and multiline", () => {
    const awkward = ["plain", "", " lead", "trail ", "has # hash", `it's "mixed"`, "back\\slash", "multi\nline\nvalue", "$DOLLAR", "tab\there", "ünï"];
    for (const val of awkward) {
      const text = addVar("A=1\n", "K", val);
      expect(varsOf(parseEnv(text)).find((x) => x.key === "K").value).toBe(val);
      expect(serializeEnv(parseEnv(text))).toBe(text);
    }
  });

  it("keeps an original quote style when it is lossless and keeps \\n-escape style", () => {
    expect(setVar("K='abc'\n", 0, { value: "new" })).toBe("K='new'\n");
    expect(setVar('K="a\\nb"\n', 0, { value: "x\ny" })).toBe('K="x\\ny"\n');
    expect(setVar("K='abc'\n", 0, { value: "it's" })).toBe('K="it\'s"\n');
  });

  it("adds and deletes variables without disturbing comments, blank lines or line endings", () => {
    const crlf = "# top\r\nA=1\r\n\r\nB=2\r\n";
    expect(addVar(crlf, "C", "3")).toBe(crlf + "C=3\r\n");
    expect(deleteVar(crlf, 0)).toBe("# top\r\n\r\nB=2\r\n");
    expect(addVar("A=1", "B", "2")).toBe("A=1\nB=2");          // no trailing newline stays that way
    expect(addVar("", "A", "1")).toBe("A=1\n");
    expect(() => addVar("", "1BAD", "x")).toThrow(EnvError);
    expect(() => setVar("A=1\n", 0, { key: "bad key" })).toThrow(EnvError);
    expect(() => setVar("A=1\n", 5, { value: "x" })).toThrow(EnvError);
  });

  it("detects duplicate names and resolves them safely (comment out by default, or remove)", () => {
    const t = "# x\nA=1\nB=2\nA=3\nC=4\nA=5\n";
    const dups = findDuplicates(varsOf(parseEnv(t)));
    expect(dups).toEqual([{ key: "A", indices: [0, 2, 4] }]);
    expect(varsOf(parseEnv(t)).filter((v) => v.duplicate).map((v) => v.key)).toEqual(["A", "A", "A"]);
    expect(resolveDuplicate(t, "A")).toBe("# x\n# A=1\nB=2\n# A=3\nC=4\nA=5\n");
    expect(resolveDuplicate(t, "A", "first")).toBe("# x\nA=1\nB=2\n# A=3\nC=4\n# A=5\n");
    expect(resolveDuplicate(t, "A", 2, "remove")).toBe("# x\nB=2\nA=3\nC=4\n");
    expect(resolveDuplicate(t, "A", { line: 4 }, "remove")).toBe("# x\nB=2\nA=3\nC=4\n");
    expect(findDuplicates(varsOf(parseEnv(resolveDuplicate(t, "A"))))).toEqual([]);
    // several names at once, in remove mode, don't shift each other
    const t2 = "A=1\nB=1\nA=2\nB=2\n";
    const out = resolveDuplicates(t2, [{ key: "A", keep: "first" }, { key: "B", keep: "last" }], "remove");
    expect(out).toBe("A=1\nB=2\n");
    expect(resolveDuplicate("A=1\nB=2\n", "A")).toBe("A=1\nB=2\n");
  });

  it("rejects binary data and never puts a value in an error message", () => {
    expect(() => parseEnv("A=1\u0000\u0001")).toThrow(EnvError);
    try { setVar("SECRET_TOKEN=hunter2hunter2\n", 0, { key: "bad key" }); } catch (e) { expect(e.message).not.toContain("hunter2"); }
    try { parseEnv("X=hunter2\u0000"); } catch (e) { expect(e.message).not.toContain("hunter2"); }
  });

  it("validates names and file names; .env.* variants are recognised; the original name is preserved", () => {
    for (const ok of ["A", "_A", "a.b-c", "DB_URL2"]) expect(isValidEnvKey(ok)).toBe(true);
    for (const bad of ["", "1A", "A B", "A=B", "é"]) expect(isValidEnvKey(bad)).toBe(false);
    for (const f of [".env", ".env.local", ".env.production", ".env.development", "prod.env", ".envrc"]) expect(looksLikeEnvFilename(f)).toBe(true);
    expect(looksLikeEnvFilename("notes.txt")).toBe(false);
    expect(cleanFilename("C:\\Users\\me\\proj\\.env.local")).toBe(".env.local");
    expect(cleanFilename("../../etc/.env")).toBe(".env");
    expect(cleanFilename("..")).toBe("");
  });

  it("inspectEnv / buildEnv summarise and generate files", () => {
    const i = inspectEnv(FILE);
    expect(i.vars).toHaveLength(7);
    expect(i.comments).toBe(1);
    const built = buildEnv([{ key: "A", value: "1" }, { key: "B", value: "x y" }]);
    expect(varsOf(parseEnv(built)).map((v) => [v.key, v.value])).toEqual([["A", "1"], ["B", "x y"]]);
  });
});

describe("record size limit (matches the server's 128 KiB sealed-record cap)", () => {
  it("computes the exact sealed size and the boundary", () => {
    expect(sealedB64Length(0)).toBe(Math.ceil((16 * 4) / 3));
    expect(sealedB64Length(MAX_PLAINTEXT_BYTES)).toBeLessThanOrEqual(MAX_SEALED_B64);
    expect(sealedB64Length(MAX_PLAINTEXT_BYTES + 3)).toBeGreaterThan(MAX_SEALED_B64);
    expect(checkEntryFits({ a: "x".repeat(1000) }).ok).toBe(true);
    expect(checkEntryFits({ a: "x".repeat(MAX_PLAINTEXT_BYTES) }).ok).toBe(false);
  });
});
