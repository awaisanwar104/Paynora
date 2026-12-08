// Reading bank and card statement files (CSV, OFX/QFX). Pure functions: used in the browser to
// preview a file and again on the server before anything is saved.
import { minorDigits } from "../money";

export interface StatementRow {
  date: string; // YYYY-MM-DD
  description: string;
  amount: bigint; // minor units; + into the account, − out of it
  fitId?: string;
}

// ---------------------------------------------------------------- CSV

/** Split CSV text into rows of cells. Handles quotes, escaped quotes, CRLF, a BOM, and , ; or tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, countOutsideQuotes(firstLine, d)] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
  return rows;
}

function countOutsideQuotes(line: string, d: string) {
  let n = 0, q = false;
  for (const ch of line) { if (ch === '"') q = !q; else if (!q && ch === d) n++; }
  return n;
}

export interface CsvMapping {
  hasHeader: boolean;
  date: number;
  description: number;
  amount: number; // -1 when the file uses separate money-in / money-out columns
  debit: number; // money out
  credit: number; // money in
  dateFormat: DateFormat;
  flipSign: boolean; // some card statements show charges as positive
}

export type DateFormat = "ymd" | "mdy" | "dmy";

/** Guess which columns hold what, from the header names (or from the data, if there is no header). */
export function guessMapping(table: string[][]): CsvMapping {
  const head = (table[0] ?? []).map((h) => h.toLowerCase());
  const find = (...names: RegExp[]) => head.findIndex((h) => names.some((n) => n.test(h)));
  const hasHeader = head.some((h) => /date|description|amount|payee|debit|credit|memo|details|withdraw|deposit/.test(h)) && !head.some((h) => /^\d/.test(h) && looksLikeDate(h));
  let m: CsvMapping;
  if (hasHeader) {
    m = {
      hasHeader,
      date: find(/^(transaction |posting |post |posted )?date/, /date/),
      description: find(/description|payee|details|narrative|^name$|merchant|^memo$/),
      amount: find(/^amount|amount$/),
      debit: find(/debit|withdrawal|money out|paid out|^out$/),
      credit: find(/credit|deposit|money in|paid in|^in$/),
      dateFormat: "ymd",
      flipSign: false,
    };
    if (m.amount >= 0 && m.debit >= 0 && m.credit >= 0) m.debit = m.credit = -1;
  } else {
    const first = table[0] ?? [];
    const date = first.findIndex(looksLikeDate);
    const amount = first.findIndex((c, i) => i !== date && /^[-+(]?[$€£]?\s?\d[\d,.]*\)?$/.test(c));
    const description = first.findIndex((c, i) => i !== date && i !== amount && /[a-z]/i.test(c));
    m = { hasHeader, date, description, amount, debit: -1, credit: -1, dateFormat: "ymd", flipSign: false };
  }
  m.dateFormat = detectDateFormat(table.slice(m.hasHeader ? 1 : 0).map((r) => r[m.date] ?? ""));
  return m;
}

function looksLikeDate(s: string) {
  return /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s) || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(s);
}

/** Pick the date order that makes every value a real date. Ties go to year-first, then month-first. */
export function detectDateFormat(values: string[]): DateFormat {
  const vs = values.filter(Boolean);
  for (const f of ["ymd", "mdy", "dmy"] as DateFormat[]) if (vs.every((v) => parseBankDate(v, f))) return f;
  return "ymd";
}

export function parseBankDate(s: string, format: DateFormat): string | null {
  const t = s.trim().split(/[ T]/)[0];
  let y: number, m: number, d: number;
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  const other = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(t);
  if (ymd) [y, m, d] = [+ymd[1], +ymd[2], +ymd[3]];
  else if (compact) [y, m, d] = [+compact[1], +compact[2], +compact[3]];
  else if (other && format !== "ymd") {
    const yy = +other[3];
    y = yy < 100 ? 2000 + yy : yy;
    [m, d] = format === "mdy" ? [+other[1], +other[2]] : [+other[2], +other[1]];
  } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1990 || y > 2100) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Read an amount as banks write it: "1,234.56", "-12.00", "(12.00)", "$12", "12.00 CR", "1.234,56".
 * Returns null for an empty cell; throws on anything else it can't read.
 */
export function parseStatementAmount(input: string, currency = "USD"): bigint | null {
  let s = input.trim();
  if (s === "" || s === "-") return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/\s?(DR|CR)$/i.test(s)) { neg = /DR$/i.test(s); s = s.replace(/\s?(DR|CR)$/i, ""); }
  s = s.replace(/[$€£¥₹\s]|[A-Z]{3}/g, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  else if (s.endsWith("-")) { neg = !neg; s = s.slice(0, -1); }
  else if (s.startsWith("+")) s = s.slice(1);
  if (/^\d{1,3}(\.\d{3})*,\d{1,3}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  s = s.replace(/,/g, "");
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`"${input}" is not an amount`);
  const digits = minorDigits(currency);
  const frac = (m[2] ?? "").padEnd(digits, "0");
  if (frac.length > digits && /[1-9]/.test(frac.slice(digits))) throw new Error(`"${input}" has too many decimals`);
  const v = BigInt(m[1]) * 10n ** BigInt(digits) + BigInt(frac.slice(0, digits) || "0");
  return neg ? -v : v;
}

export function rowsFromCsv(table: string[][], m: CsvMapping, currency = "USD"): { rows: StatementRow[]; errors: string[] } {
  const rows: StatementRow[] = [];
  const errors: string[] = [];
  const body = m.hasHeader ? table.slice(1) : table;
  body.forEach((r, i) => {
    const line = i + (m.hasHeader ? 2 : 1);
    const date = parseBankDate(r[m.date] ?? "", m.dateFormat);
    if (!date) { errors.push(`Row ${line}: "${r[m.date] ?? ""}" is not a date`); return; }
    let amount: bigint | null;
    try {
      if (m.amount >= 0) amount = parseStatementAmount(r[m.amount] ?? "", currency);
      else {
        const out = parseStatementAmount(r[m.debit] ?? "", currency);
        const inn = parseStatementAmount(r[m.credit] ?? "", currency);
        amount = out === null && inn === null ? null : (inn ?? 0n) - abs(out ?? 0n);
      }
    } catch (e) {
      errors.push(`Row ${line}: ${(e as Error).message}`);
      return;
    }
    if (amount === null || amount === 0n) return; // blank or zero lines (balances, headers) are skipped
    if (m.flipSign) amount = -amount;
    const description = (r[m.description] ?? "").replace(/\s+/g, " ").trim() || "(no description)";
    rows.push({ date, description: description.slice(0, 300), amount });
  });
  return { rows, errors };
}

const abs = (v: bigint) => (v < 0n ? -v : v);

// ---------------------------------------------------------------- OFX / QFX

/** Read STMTTRN blocks from OFX 1.x (SGML) or 2.x (XML). */
export function parseOfx(text: string, currency = "USD"): { rows: StatementRow[]; errors: string[] } {
  const rows: StatementRow[] = [];
  const errors: string[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const tag = (b: string, t: string) => new RegExp(`<${t}>([^<\\r\\n]*)`, "i").exec(b)?.[1]?.trim() ?? "";
  blocks.forEach((b, i) => {
    const date = parseBankDate(tag(b, "DTPOSTED").slice(0, 8), "ymd");
    let amount: bigint | null = null;
    try { amount = parseStatementAmount(tag(b, "TRNAMT"), currency); } catch { /* reported below */ }
    if (!date || amount === null) { errors.push(`Transaction ${i + 1}: missing date or amount`); return; }
    if (amount === 0n) return;
    const name = decodeEntities(tag(b, "NAME"));
    const memo = decodeEntities(tag(b, "MEMO"));
    const description = (name && memo && !memo.includes(name) ? `${name} ${memo}` : name || memo || "(no description)").replace(/\s+/g, " ").slice(0, 300);
    rows.push({ date, description, amount, fitId: tag(b, "FITID") || undefined });
  });
  return { rows, errors };
}

function decodeEntities(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'");
}

export function looksLikeOfx(text: string) {
  return /<OFX>|OFXHEADER/i.test(text.slice(0, 2000));
}

// ---------------------------------------------------------------- duplicates

/**
 * A stable key per statement line, so importing an overlapping file twice adds nothing new.
 * The bank's own id wins; otherwise date + amount + description, numbered for identical lines
 * on the same day (two coffees at the same shop).
 */
export function fingerprints(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    if (r.fitId) return `fit:${r.fitId}`;
    const base = `${r.date}|${r.amount}|${normalize(r.description)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}

export function normalize(description: string) {
  return description.toLowerCase().replace(/\s+/g, " ").trim();
}
