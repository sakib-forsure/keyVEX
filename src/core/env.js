/**
 * Lossless `.env` parser / editor. Pure functions; runs entirely in the browser; never logs, never throws an error that
 * contains a value (messages carry at most a line number).
 *
 * Design: the file is tokenised into *items* (blank line, comment, variable, unparsable line). Every item keeps its
 * original text (`raw`) and its own line terminator (`eol`). Serialising untouched items emits `raw + eol`, so
 *     serializeEnv(parseEnv(text)) === text      for ANY input (comments, blank lines, quotes, CRLF, multiline, BOM …)
 * Only the item that is edited gets re-encoded; everything around it is left byte for byte.
 *
 * Syntax understood (the common denominator of dotenv / python-dotenv / docker compose):
 *     KEY=value            unquoted; ends at end of line or at whitespace followed by `#` (inline comment)
 *     export KEY=value     optional `export` prefix
 *     KEY="a b\n c"        double quotes: may span lines; escapes \n \r \t \" \\ are decoded
 *     KEY='literal'        single quotes: fully literal, may span lines
 *     KEY=`literal`        backticks: fully literal
 *     # comment            whole-line comment
 * A quote that is never closed is treated as an ordinary unquoted value on its own line (same as dotenv).
 * Variable names are case-sensitive; `[A-Za-z_][A-Za-z0-9_.-]*`.
 */

export class EnvError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
export const isValidEnvKey = (k) => typeof k === "string" && k.length <= 256 && ENV_KEY_RE.test(k);

const LINE_RE = /^(\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)([ \t]*)=([ \t]*)(.*)$/;
const QUOTES = ['"', "'", "`"];

/* ------------------------------------------------------------------------------------------------ tokenising */

function splitPhysical(text) {
  const out = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0] === "" && m.index >= text.length) break;
    out.push({ text: m[1], eol: m[2] });
    if (m[2] === "") break;
  }
  return out;
}

/** Index of the closing quote in `s` starting the search at `from`, or -1. Double quotes honour backslash escapes. */
function findClosing(s, q, from) {
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (q === '"' && c === "\\") { i++; continue; }
    if (c === q) return i;
  }
  return -1;
}

function decodeDouble(inner) {
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === "\\" && i + 1 < inner.length) {
      const n = inner[i + 1];
      if (n === "n") { out += "\n"; i++; continue; }
      if (n === "r") { out += "\r"; i++; continue; }
      if (n === "t") { out += "\t"; i++; continue; }
      if (n === '"') { out += '"'; i++; continue; }
      if (n === "\\") { out += "\\"; i++; continue; }
    }
    out += c;
  }
  return out;
}

const normNewlines = (s) => s.replace(/\r\n?/g, "\n");

/**
 * @typedef {object} EnvItem
 * @property {"blank"|"comment"|"var"|"raw"} kind
 * @property {string} raw       original text of the item (may contain line breaks for multiline values), WITHOUT its final eol
 * @property {string} eol       the line terminator that followed it ("" for a last line without newline)
 * @property {number} line      1-based first physical line
 * @property {number} endLine   1-based last physical line
 * var only:
 * @property {string} key
 * @property {string} value     decoded value (CRLF inside values normalised to LF)
 * @property {""|'"'|"'"|"`"} quote
 * @property {boolean} exported
 * @property {string} pre       leading whitespace
 * @property {string} sp1       whitespace between key and "="
 * @property {string} sp2       whitespace between "=" and the value
 * @property {string} tail      everything after the value (inline comment incl. its leading spaces)
 * @property {boolean} multiline
 * @property {boolean} escNl    value was written with "\n" escapes on one line (kept when re-encoding)
 */

export function parseEnv(input) {
  let text = String(input ?? "");
  let bom = "";
  if (text.charCodeAt(0) === 0xfeff) { bom = "﻿"; text = text.slice(1); }
  if (text.includes("\u0000")) throw new EnvError("BINARY", "This file looks like binary data, not a text .env file.");

  const phys = splitPhysical(text);
  const items = [];
  let invalid = 0;

  for (let i = 0; i < phys.length; i++) {
    const { text: t, eol } = phys[i];
    const lineNo = i + 1;
    const trimmed = t.trim();
    if (trimmed === "") { items.push({ kind: "blank", raw: t, eol, line: lineNo, endLine: lineNo }); continue; }
    if (trimmed.startsWith("#")) { items.push({ kind: "comment", raw: t, eol, line: lineNo, endLine: lineNo }); continue; }
    const m = LINE_RE.exec(t);
    if (!m) { invalid++; items.push({ kind: "raw", raw: t, eol, line: lineNo, endLine: lineNo }); continue; }

    const [, pre, exp, key, sp1, sp2, rest] = m;
    const base = { kind: "var", key, exported: !!exp, pre, sp1, sp2, line: lineNo };
    const q = rest[0];

    if (QUOTES.includes(q)) {
      // gather physical lines until the closing quote
      let body = rest;
      let last = i;
      let close = findClosing(body, q, 1);
      while (close === -1 && last + 1 < phys.length) {
        last++;
        body += phys[last - 1].eol + phys[last].text;
        close = findClosing(body, q, 1);
      }
      if (close !== -1) {
        const after = body.slice(close + 1);
        if (after.trim() === "" || /^\s*#/.test(after)) {
          const inner = body.slice(1, close);
          const multiline = last > i;
          const value = q === '"' ? decodeDouble(normNewlines(inner)) : normNewlines(inner);
          const rawWhole = t.slice(0, t.length - rest.length) + body;
          items.push({
            ...base, value, quote: q, tail: after, multiline,
            escNl: q === '"' && !multiline && /\\n/.test(inner),
            raw: rawWhole, eol: phys[last].eol, endLine: last + 1
          });
          i = last;
          continue;
        }
      }
      // unterminated or trailing junk after the quote → ordinary unquoted value (first line only)
    }

    // unquoted: inline comment starts at whitespace + '#'
    let value = rest;
    let tail = "";
    const hash = rest.search(/\s#/);
    if (hash !== -1) { value = rest.slice(0, hash); tail = rest.slice(hash); }
    const trimmedVal = value.replace(/\s+$/, "");
    if (trimmedVal.length !== value.length) tail = value.slice(trimmedVal.length) + tail;
    items.push({ ...base, value: trimmedVal, quote: "", tail, multiline: false, escNl: false, raw: t, eol, endLine: lineNo });
  }

  // dominant line ending (for lines we add)
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  const eol = crlf > lf ? "\r\n" : "\n";

  return { bom, items, eol, invalid, size: text.length };
}

export function serializeEnv(parsed) {
  return (parsed.bom || "") + parsed.items.map((it) => it.raw + it.eol).join("");
}

/** Variables only, in file order. `index` is the position in this list (what edit functions take). */
export function varsOf(parsed) {
  const out = [];
  const seen = new Map();
  for (const it of parsed.items) if (it.kind === "var") seen.set(it.key, (seen.get(it.key) || 0) + 1);
  for (const it of parsed.items) {
    if (it.kind !== "var") continue;
    out.push({
      index: out.length, key: it.key, value: it.value, quote: it.quote, exported: it.exported,
      line: it.line, endLine: it.endLine, multiline: it.multiline, comment: it.tail.replace(/^\s*#\s?/, "").trim(),
      duplicate: seen.get(it.key) > 1
    });
  }
  return out;
}

/** Convenience: parse text → { vars, duplicates, invalid, counts }. */
export function inspectEnv(text) {
  const parsed = parseEnv(text);
  const vars = varsOf(parsed);
  return { vars, duplicates: findDuplicates(vars), invalid: parsed.invalid, comments: parsed.items.filter((i) => i.kind === "comment").length };
}

/** [{ key, indices: number[] }] for every variable name defined more than once. */
export function findDuplicates(vars) {
  const by = new Map();
  for (const v of vars) {
    if (!by.has(v.key)) by.set(v.key, []);
    by.get(v.key).push(v.index);
  }
  return [...by.entries()].filter(([, a]) => a.length > 1).map(([key, indices]) => ({ key, indices }));
}

/* ------------------------------------------------------------------------------------------------ encoding */

function unquotedSafe(v) {
  if (v === "") return true;
  if (/^\s|\s$/.test(v)) return false;
  if (/[\r\n"'`#$]/.test(v)) return false;
  return true;
}

/**
 * Chooses the quoting that needs the fewest transformations (so the value round-trips verbatim):
 * keeps `preferred` when it is lossless, otherwise unquoted → single quotes → double quotes.
 * @returns {{ text: string, quote: ""|'"'|"'"|"`" }}
 */
export function encodeValue(value, { preferred = null, eol = "\n", escNl = false } = {}) {
  const v = String(value ?? "");
  const lossless = (q) => (q === "" ? unquotedSafe(v) : q === '"' ? true : !v.includes(q));
  const double = () => {
    let s = v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r");
    s = escNl ? s.replace(/\n/g, "\\n") : s.replace(/\n/g, eol);
    return { text: `"${s}"`, quote: '"' };
  };
  const order = [];
  if (preferred !== null && preferred !== undefined) order.push(preferred);
  order.push("", "'", '"');
  for (const q of order) {
    if (!lossless(q)) continue;
    if (q === "") return { text: v, quote: "" };
    if (q === '"') return double();
    return { text: `${q}${v.replace(/\n/g, eol)}${q}`, quote: q };
  }
  return double();
}

const rebuildVar = (it, key, value, eol) => {
  const enc = encodeValue(value, { preferred: it.quote, eol, escNl: it.escNl });
  const raw = `${it.pre}${it.exported ? "export " : ""}${key}${it.sp1}=${it.sp2}${enc.text}${it.tail}`;
  return { ...it, key, value: String(value ?? ""), quote: enc.quote, raw, multiline: enc.text.includes("\n") || enc.text.includes("\r"), endLine: it.line };
};

/* ------------------------------------------------------------------------------------------------ edits */

function nthVarPos(parsed, index) {
  let n = -1;
  for (let i = 0; i < parsed.items.length; i++) {
    if (parsed.items[i].kind === "var" && ++n === index) return i;
  }
  throw new EnvError("NO_SUCH_VARIABLE", "That variable no longer exists in the file.");
}

/** Replace the key and/or value of the `index`-th variable. Returns the new file text. */
export function setVar(text, index, { key, value } = {}) {
  const parsed = parseEnv(text);
  const pos = nthVarPos(parsed, index);
  const it = parsed.items[pos];
  const nextKey = key === undefined ? it.key : String(key).trim();
  if (!isValidEnvKey(nextKey)) throw new EnvError("BAD_KEY", "Variable names may use letters, digits, “_”, “.” and “-”, and cannot start with a digit.");
  const nextValue = value === undefined ? it.value : String(value);
  if (nextKey === it.key && nextValue === it.value) return text;
  parsed.items[pos] = rebuildVar(it, nextKey, nextValue, parsed.eol);
  return serializeEnv(parsed);
}

/** Append `KEY=value` at the end (keeps the file's line-ending style and trailing-newline habit). */
export function addVar(text, key, value, { exported = false } = {}) {
  const k = String(key ?? "").trim();
  if (!isValidEnvKey(k)) throw new EnvError("BAD_KEY", "Variable names may use letters, digits, “_”, “.” and “-”, and cannot start with a digit.");
  const parsed = parseEnv(text);
  const last = parsed.items[parsed.items.length - 1];
  const endedWithNewline = !last || last.eol !== "";
  if (last && last.eol === "") last.eol = parsed.eol;
  const enc = encodeValue(value, { eol: parsed.eol });
  const raw = `${exported ? "export " : ""}${k}=${enc.text}`;
  const lineNo = last ? last.endLine + 1 : 1;
  parsed.items.push({
    kind: "var", key: k, value: String(value ?? ""), quote: enc.quote, exported, pre: "", sp1: "", sp2: "", tail: "",
    multiline: /[\r\n]/.test(enc.text), escNl: false, raw, eol: endedWithNewline ? parsed.eol : "", line: lineNo, endLine: lineNo
  });
  return serializeEnv(parsed);
}

/** Remove the `index`-th variable (its own line(s) only — neighbouring comments/blank lines are untouched). */
export function deleteVar(text, index) {
  const parsed = parseEnv(text);
  const pos = nthVarPos(parsed, index);
  const wasLast = pos === parsed.items.length - 1;
  parsed.items.splice(pos, 1);
  // keep "no trailing newline" files tidy: if we removed the unterminated last line, terminate nothing extra
  if (wasLast && parsed.items.length) {
    const prev = parsed.items[parsed.items.length - 1];
    if (prev.eol !== "" && !/\n$/.test(text)) prev.eol = "";
  }
  return serializeEnv(parsed);
}

/**
 * Safe resolution of a duplicated variable: keep one definition, and either comment the others out (default — nothing is
 * lost, fully reversible) or remove them.
 * @param {number|"first"|"last"|{line:number}} keep  which definition to keep: variable index, or `{line}` (stable when resolving several keys in a row). Default "last" = what dotenv uses at runtime
 * @param {"comment"|"remove"} mode
 */
export function resolveDuplicate(text, key, keep = "last", mode = "comment") {
  return resolveDuplicates(text, [{ key, keep }], mode);
}

/** Resolve several duplicated names in ONE pass (all choices refer to the file as it is now, so nothing shifts). */
export function resolveDuplicates(text, choices, mode = "comment") {
  const parsed = parseEnv(text);
  const toRemove = new Set();
  const toComment = new Set();
  for (const { key, keep = "last" } of choices) {
    const positions = [];
    parsed.items.forEach((it, i) => { if (it.kind === "var" && it.key === key) positions.push(i); });
    if (positions.length < 2) continue;
    const varIndexOf = (pos) => parsed.items.slice(0, pos).filter((x) => x.kind === "var").length;
    let keepPos;
    if (keep === "first") keepPos = positions[0];
    else if (keep === "last") keepPos = positions[positions.length - 1];
    else if (keep && typeof keep === "object") keepPos = positions.find((p) => parsed.items[p].line === keep.line) ?? positions[positions.length - 1];
    else keepPos = positions.find((p) => varIndexOf(p) === keep) ?? positions[positions.length - 1];
    for (const pos of positions) if (pos !== keepPos) (mode === "remove" ? toRemove : toComment).add(pos);
  }
  parsed.items = parsed.items.flatMap((it, i) => {
    if (toRemove.has(i)) return [];
    if (!toComment.has(i)) return [it];
    const crlf = it.raw.includes("\r\n");
    const raw = it.raw.split(/\r\n|\n|\r/).map((l) => (l.trim() === "" ? l : "# " + l)).join(crlf ? "\r\n" : "\n");
    return [{ kind: "comment", raw, eol: it.eol, line: it.line, endLine: it.endLine }];
  });
  return serializeEnv(parsed);
}

/** Build a fresh file from `[{key, value}]` (used by "new file"). */
export function buildEnv(pairs, eol = "\n") {
  let out = "";
  for (const p of pairs) {
    if (!isValidEnvKey(p.key)) throw new EnvError("BAD_KEY", "Variable names may use letters, digits, “_”, “.” and “-”, and cannot start with a digit.");
    out += `${p.key}=${encodeValue(p.value, { eol }).text}${eol}`;
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------ file names */

/** `.env`, `.env.local`, `.env.production`, `prod.env`, `.envrc`, `env` … */
export const looksLikeEnvFilename = (name) => /^(\.env(\..+)?|.+\.env|env|\.envrc|env\..+)$/i.test(String(name || "").trim());

/** Strips any path, control characters and path separators; keeps dots (".env.local"). Returns "" if nothing usable. */
export function cleanFilename(name, max = 120) {
  // eslint-disable-next-line no-control-regex
  const base = String(name ?? "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
  return base === "." || base === ".." ? "" : base;
}

export const maskValue = (v) => (v === "" ? "" : "••••••••••••");
