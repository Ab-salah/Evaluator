import { createHash } from "crypto";
import {
  helpLabel,
  isHelpCode,
  isReasonCode,
  NON_TELECOM,
  NOT_AVAILABLE,
  reasonLabel,
  SURVEY_OPERATORS,
  wantsSignLabel,
} from "./questions";

// Reading and writing survey spreadsheets in the layout of the team's Google
// Form export ("2025 Reseller wave 3.csv" and the like), so old waves can be
// imported and new ones exported back into the same spreadsheet layout.

/** Splits CSV text into rows. Handles quotes, line breaks inside quotes, CRLF, a BOM, and ; or tab delimiters. */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const firstLine = text.slice(0, text.search(/\r?\n/) >>> 0 || text.length);
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delim = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

/** One CSV cell: quoted when needed, and spreadsheet formulas (=, +, -, @) defused. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---- Google Form column names ----

type Op = (typeof SURVEY_OPERATORS)[number];

/** How the Google Form names each operator in its columns and answers. */
const FORM: Record<Op, { name: string; sim: string; mrs: string; coverage: string; aliases: RegExp }> = {
  Zain: { name: "Zain", sim: "Zain", mrs: "Zain MRS Performance (MOBILE MRS)", coverage: "How would you rate Zain's coverage in this area?", aliases: /\bzain\b/i },
  stc: { name: "STC", sim: "STC", mrs: "STC MRz-MPOs Performance", coverage: "How would you rate STC's coverage in this area?", aliases: /\bstc\b|\bviva\b/i },
  Batelco: { name: "Batelco", sim: "BATELCO", mrs: "BATELCO MRS Performance (MOBILE MRS)", coverage: "How would you rate Batelco's coverage in this area?", aliases: /\bbatelco\b|\bbeyon\b/i },
};
// The form asks about coverage in this order.
const COVERAGE_ORDER: Op[] = ["Zain", "Batelco", "stc"];

export const FORM_HEADER = [
  "Timestamp",
  "Area",
  ...SURVEY_OPERATORS.map((op) => FORM[op].name),
  "Shop Name",
  "Sign Board",
  "Sims Available ",
  ...SURVEY_OPERATORS.map((op) => FORM[op].mrs),
  "Most Sold Connection",
  "Reasons for Being Most Sold",
  ...COVERAGE_ORDER.map((op) => FORM[op].coverage),
  "Would you like to have Zain sign board in future?",
  "What do you believe is cause of decline of sales?",
  "What would help you sell Zain more? (If having Zain and not most sold)",
  "Voice of Reseller",
];

/** The operator a cell or header names, if any. */
export function operatorNamed(text: string): Op | null {
  const t = text.trim();
  if (!t) return null;
  return SURVEY_OPERATORS.find((op) => FORM[op].aliases.test(t)) ?? null;
}

// ---- Reading answers ----

const blank = (v: string | undefined) => !v || /^\s*(0|-|n\/?a|na|none|nil|null)?\s*$/i.test(v);
const clean = (v: string | undefined) => (blank(v) ? null : v!.trim().replace(/\s+/g, " "));
const cleanText = (v: string | undefined) => (blank(v) ? null : v!.trim().replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n"));

function brandingOf(v: string | undefined): string {
  const t = (v ?? "").trim().toLowerCase();
  if (t.startsWith("full")) return "FULL";
  if (t.startsWith("gen")) return "GENERIC";
  return "NONE";
}

function ratingOf(v: string | undefined): string | null {
  const t = (v ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/not avail|n\/a|not sold|unavailable/.test(t)) return NOT_AVAILABLE;
  if (/^(very )?good|^excellent|^strong/.test(t)) return "GOOD";
  if (/^fair|^average|^ok|^okay|^normal|^medium/.test(t)) return "FAIR";
  if (/^bad|^poor|^weak|^very bad/.test(t)) return "BAD";
  return null;
}

function wantsOf(v: string | undefined): string | null {
  const t = (v ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/did ?n.?t|not asked|didn/.test(t)) return "NOT_ASKED";
  if (t.startsWith("y")) return "YES";
  if (t.startsWith("n")) return "NO";
  return null;
}

/** A standard answer when the text matches one's label, else the words as written. */
function codeOrText(v: string | undefined, isCode: (s: string) => boolean, labelOf: (s: string) => string, codes: string[]): string | null {
  const t = clean(v);
  if (!t) return null;
  const code = codes.find((c) => labelOf(c).toLowerCase() === t.toLowerCase() || c.toLowerCase() === t.toLowerCase());
  if (code && isCode(code)) return code;
  // The form spells one option "Customers Demand".
  if (/^customers? demand$/i.test(t)) return "CUSTOMER_DEMAND";
  if (/^(support\/?)?(good )?relation( with salesman)?$/i.test(t)) return "RELATION";
  return t;
}

/** "2026/02/01 10:11:06 AM GMT+3", "2/1/2026 10:11:06", ISO dates and plain dates. */
export function parseFormDate(v: string | undefined): Date | null {
  const t = (v ?? "").trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(t)) {
    const iso = Date.parse(t);
    if (!Number.isNaN(iso)) return new Date(iso);
  }
  let m = t.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?\s*(?:GMT|UTC)?\s*([+-]\d{1,2})?(?::?(\d{2}))?/i);
  let y: number, mo: number, d: number;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?\s*(?:GMT|UTC)?\s*([+-]\d{1,2})?(?::?(\d{2}))?/i);
    if (!m) {
      const parsed = Date.parse(t);
      return Number.isNaN(parsed) ? null : new Date(parsed);
    }
    // Google Sheets in English exports month first.
    [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo > 12 && d <= 12) [mo, d] = [d, mo];
  }
  let h = Number(m[4] ?? 12);
  const min = Number(m[5] ?? 0);
  const s = Number(m[6] ?? 0);
  const ampm = m[7]?.toUpperCase();
  if (ampm === "PM" && h < 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;
  // Bahrain time (UTC+3) unless the cell says otherwise.
  const offsetH = m[8] !== undefined ? Number(m[8]) : 3;
  const offsetM = m[9] !== undefined ? Number(m[9]) * Math.sign(offsetH || 1) : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, mo - 1, d, h - offsetH, min - offsetM, s));
}

export type ImportedRow = {
  /** Line number in the file, for messages (the header is line 1). */
  line: number;
  visitedAt: Date | null;
  area: string;
  shopName: string;
  signBoard: string;
  operators: Record<string, { branding: string; sim: boolean; mrs: string | null; coverage: string | null }>;
  mostSold: string | null;
  mostSoldReason: string | null;
  wantsHomeSign: string | null;
  declineCause: string | null;
  helpSellMore: string | null;
  voice: string | null;
  /** Fingerprint of the row, so importing the same file twice adds nothing. */
  key: string;
};

export type ParsedImport = {
  rows: ImportedRow[];
  /** Rows that could not be used, with the reason. */
  skipped: { line: number; reason: string }[];
  /** Questions the file has no column for. */
  missingColumns: string[];
  /** Columns the importer did not recognise (ignored). */
  ignoredColumns: string[];
  /** Answers kept in the reseller's own words, per question. */
  ownWords: { question: string; values: string[] }[];
};

type Columns = {
  timestamp?: number;
  area?: number;
  shopName?: number;
  signBoard?: number;
  sims?: number;
  mostSold?: number;
  reason?: number;
  wantsSign?: number;
  decline?: number;
  help?: number;
  voice?: number;
  branding: Partial<Record<Op, number>>;
  mrs: Partial<Record<Op, number>>;
  coverage: Partial<Record<Op, number>>;
};

function mapColumns(header: string[]): { cols: Columns; ignored: string[] } {
  const cols: Columns = { branding: {}, mrs: {}, coverage: {} };
  const ignored: string[] = [];
  header.forEach((raw, i) => {
    const h = raw.trim().toLowerCase().replace(/\s+/g, " ");
    const take = (k: Exclude<keyof Columns, "branding" | "mrs" | "coverage">) => {
      if (cols[k] === undefined) cols[k] = i;
    };
    if (/^(time ?stamp|date|visit(ed)? (date|on))$/.test(h)) take("timestamp");
    else if (/^(area|location|town)$/.test(h)) take("area");
    else if (/shop ?name|^shop$|^reseller$/.test(h)) take("shopName");
    else if (/would you like/.test(h) && /sign ?board/.test(h)) take("wantsSign");
    else if (/^sign ?board/.test(h)) take("signBoard");
    else if (/sims? (available|availability)/.test(h)) take("sims");
    // Before "most sold": this question's wording also says "not most sold".
    else if (/help you sell|sell .* more/.test(h)) take("help");
    else if (/decline/.test(h)) take("decline");
    else if (/reason/.test(h) && /most ?sold/.test(h)) take("reason");
    else if (/most ?sold/.test(h)) take("mostSold");
    else if (/voice of (the )?resell?er|^comments?$|^remarks?$/.test(h)) take("voice");
    else {
      const op = operatorNamed(h);
      if (op && /coverage/.test(h)) cols.coverage[op] ??= i;
      else if (op && /mrs|mrz|mpos|performance|device/.test(h)) cols.mrs[op] ??= i;
      else if (op && (h === FORM[op].name.toLowerCase() || /^(\w+ )?(branding|stickers?|posters?)$|branding/.test(h) || h.split(" ").length === 1)) cols.branding[op] ??= i;
      else if (raw.trim()) ignored.push(raw.trim());
    }
  });
  return { cols, ignored };
}

/**
 * Reads a survey CSV in the Google Form layout. Column order does not
 * matter and the extra columns of this app's own export are ignored, so an
 * exported file can be imported again.
 */
export function readSurveyCsv(text: string): ParsedImport {
  const table = parseCsv(text);
  const result: ParsedImport = { rows: [], skipped: [], missingColumns: [], ignoredColumns: [], ownWords: [] };
  if (table.length === 0) return { ...result, missingColumns: ["Shop Name"] };
  const { cols, ignored } = mapColumns(table[0]);
  result.ignoredColumns = ignored;

  const need: [keyof Columns | string, string][] = [
    ["shopName", "Shop Name"],
    ["area", "Area"],
    ["timestamp", "Timestamp"],
    ["signBoard", "Sign Board"],
    ["sims", "Sims Available"],
    ["mostSold", "Most Sold Connection"],
    ["reason", "Reasons for Being Most Sold"],
    ["wantsSign", "Would you like to have Zain sign board in future?"],
    ["voice", "Voice of Reseller"],
  ];
  for (const [k, label] of need) if ((cols as Record<string, unknown>)[k] === undefined) result.missingColumns.push(label);
  for (const op of SURVEY_OPERATORS) {
    if (cols.branding[op] === undefined) result.missingColumns.push(`${FORM[op].name} (branding)`);
    if (cols.mrs[op] === undefined) result.missingColumns.push(FORM[op].mrs);
    if (cols.coverage[op] === undefined) result.missingColumns.push(FORM[op].coverage);
  }
  if (cols.shopName === undefined) return result;

  const own = { reason: new Set<string>(), help: new Set<string>() };
  const at = (r: string[], i: number | undefined) => (i === undefined ? undefined : r[i]);

  table.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const shopName = clean(at(r, cols.shopName));
    if (!shopName) {
      result.skipped.push({ line, reason: "No shop name" });
      return;
    }
    const area = clean(at(r, cols.area)) ?? "Unknown area";
    const simText = at(r, cols.sims) ?? "";
    const sims = new Set(
      simText
        .split(/[;,/|+&\n]|\band\b/i)
        .map((s) => operatorNamed(s))
        .filter((o): o is Op => o !== null),
    );
    const operators = Object.fromEntries(
      SURVEY_OPERATORS.map((op) => {
        const coverage = ratingOf(at(r, cols.coverage[op]));
        return [
          op,
          {
            branding: brandingOf(at(r, cols.branding[op])),
            sim: sims.has(op),
            mrs: ((m) => (m === NOT_AVAILABLE ? null : m))(ratingOf(at(r, cols.mrs[op]))),
            coverage,
          },
        ];
      }),
    );
    const signText = (at(r, cols.signBoard) ?? "").trim();
    const signOp = /non|own|no |none/i.test(signText) ? null : operatorNamed(signText);
    const reason = codeOrText(at(r, cols.reason), isReasonCode, reasonLabel, ["CUSTOMER_DEMAND", "NETWORK", "COMMISSION", "PACKAGE", "RELATION", "EASY_ACTIVATION", "ONLY_AVAILABLE"]);
    if (reason && !isReasonCode(reason)) own.reason.add(reason);
    // "Zain not available" and the like mean the question did not apply.
    const helpRaw = at(r, cols.help);
    const help = /not avail|only\b.*\b(avai|avil)/i.test(helpRaw ?? "")
      ? null
      : codeOrText(helpRaw, isHelpCode, helpLabel, ["EXCLUSIVE_PACKAGES", "MORE_COMMISSION", "BETTER_NETWORK", "NEW_DEVICE", "FREE_GIFTS"]);
    if (help && !isHelpCode(help)) own.help.add(help);
    const timestampRaw = (at(r, cols.timestamp) ?? "").trim();

    result.rows.push({
      line,
      visitedAt: parseFormDate(timestampRaw),
      area,
      shopName,
      signBoard: signOp ?? NON_TELECOM,
      operators,
      mostSold: operatorNamed(at(r, cols.mostSold) ?? ""),
      mostSoldReason: reason,
      wantsHomeSign: wantsOf(at(r, cols.wantsSign)),
      declineCause: cleanText(at(r, cols.decline)),
      helpSellMore: help,
      voice: cleanText(at(r, cols.voice)),
      key: createHash("sha256").update(`${timestampRaw}|${shopName.toLowerCase()}|${area.toLowerCase()}`).digest("hex").slice(0, 32),
    });
  });

  if (own.reason.size) result.ownWords.push({ question: "Reasons for being most sold", values: [...own.reason] });
  if (own.help.size) result.ownWords.push({ question: "What would help sell Zain more", values: [...own.help] });
  return result;
}

// ---- Writing answers ----

export type ExportableResponse = {
  id: string;
  visitedAt: Date;
  area: string;
  shop: { name: string; code: string | null };
  signBoard: string;
  mostSold: string | null;
  mostSoldReason: string | null;
  wantsHomeSign: string | null;
  declineCause: string | null;
  helpSellMore: string | null;
  voice: string | null;
  source: string;
  wave: { name: string };
  submittedBy: { name: string } | null;
  operators: { operator: string; branding: string; simAvailable: boolean; mrs: string | null; coverage: string | null }[];
};

const title = (code: string | null | undefined) => (code ? code.charAt(0) + code.slice(1).toLowerCase() : "");

/** "2026/02/01 10:11:06 AM GMT+3", the way the Google Form stamps answers. */
export function formTimestamp(d: Date, timeZone = process.env.TZ || "Asia/Bahrain"): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
      timeZoneName: "shortOffset",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ${parts.dayPeriod} ${parts.timeZoneName}`;
}

/** Survey responses as CSV in the Google Form layout, plus a few columns of this app's own at the end. */
export function surveyCsv(responses: ExportableResponse[]): string {
  const header = [...FORM_HEADER, "Wave", "Shop code", "Surveyed by", "Entered", "Response ID"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of responses) {
    const op = (name: Op) => r.operators.find((o) => o.operator === name);
    const coverage = (name: Op) => {
      const c = op(name)?.coverage;
      return c === NOT_AVAILABLE ? `${FORM[name].name} not available` : title(c);
    };
    const row = [
      formTimestamp(r.visitedAt),
      r.area,
      ...SURVEY_OPERATORS.map((name) => title(op(name)?.branding ?? "NONE")),
      r.shop.name,
      r.signBoard === NON_TELECOM ? "Non-Telecom" : SURVEY_OPERATORS.includes(r.signBoard as Op) ? FORM[r.signBoard as Op].sim : r.signBoard,
      SURVEY_OPERATORS.filter((name) => op(name)?.simAvailable)
        .map((name) => FORM[name].sim)
        .join(";"),
      ...SURVEY_OPERATORS.map((name) => title(op(name)?.mrs)),
      r.mostSold && SURVEY_OPERATORS.includes(r.mostSold as Op) ? FORM[r.mostSold as Op].name : (r.mostSold ?? ""),
      r.mostSoldReason ? reasonLabel(r.mostSoldReason) : "",
      ...COVERAGE_ORDER.map(coverage),
      r.wantsHomeSign ? wantsSignLabel(r.wantsHomeSign) : "",
      r.declineCause ?? "",
      r.helpSellMore ? helpLabel(r.helpSellMore) : "",
      r.voice ?? "",
      r.wave.name,
      r.shop.code ?? "",
      r.submittedBy?.name ?? "",
      r.source === "IMPORT" ? "Imported" : "In the app",
      r.id,
    ];
    lines.push(row.map(csvCell).join(","));
  }
  return String.fromCharCode(0xfeff) + lines.join("\r\n") + "\r\n";
}
