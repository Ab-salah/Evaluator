// The reseller survey: its questions, answer options and labels, in one
// place. Choice answers are stored as these codes and shown with the labels,
// so a label can be reworded without touching stored answers.
//
// No server-only imports here: the survey form uses this file in the browser.

export const SURVEY_OPERATORS = ["Zain", "stc", "Batelco"] as const;
export type SurveyOperatorName = (typeof SURVEY_OPERATORS)[number];

export type Option = { code: string; label: string };

export const BRANDING: Option[] = [
  { code: "FULL", label: "Full" },
  { code: "GENERIC", label: "Generic" },
  { code: "NONE", label: "None" },
];

export const RATINGS: Option[] = [
  { code: "GOOD", label: "Good" },
  { code: "FAIR", label: "Fair" },
  { code: "BAD", label: "Bad" },
];

export const NOT_AVAILABLE = "NOT_AVAILABLE";
export const COVERAGE: Option[] = [...RATINGS, { code: NOT_AVAILABLE, label: "Not available" }];

/** Sign board over the shop: an operator's, or the shop's own (non-telecom). */
export const NON_TELECOM = "NON_TELECOM";
export const SIGN_BOARDS: Option[] = [{ code: NON_TELECOM, label: "Non-telecom" }, ...SURVEY_OPERATORS.map((op) => ({ code: op, label: op }))];

export const WANTS_SIGN: Option[] = [
  { code: "YES", label: "Yes" },
  { code: "NO", label: "No" },
  { code: "NOT_ASKED", label: "Did not ask" },
];

/** Why the most sold connection sells most. Anything else is kept in the reseller's own words. */
export const MOST_SOLD_REASONS: Option[] = [
  { code: "CUSTOMER_DEMAND", label: "Customer demand" },
  { code: "NETWORK", label: "Better network coverage" },
  { code: "COMMISSION", label: "Better commission" },
  { code: "PACKAGE", label: "Better package" },
  { code: "RELATION", label: "Relation with salesman" },
  { code: "EASY_ACTIVATION", label: "Easy activation" },
  { code: "ONLY_AVAILABLE", label: "Only one available" },
];

/** What would help sell the home brand more (asked when it is sold but not most sold). */
export const HELP_SELL_MORE: Option[] = [
  { code: "EXCLUSIVE_PACKAGES", label: "Exclusive packages" },
  { code: "MORE_COMMISSION", label: "More commission" },
  { code: "BETTER_NETWORK", label: "Better network coverage" },
  { code: "NEW_DEVICE", label: "Newer registration device" },
  { code: "FREE_GIFTS", label: "Free gifts" },
];

/** Quick picks for the "cause of decline in sales" answer, which is free text. */
export const DECLINE_PICKS = ["Packages are expensive", "Outdoor kiosks nearby", "Low commission", "Network problems", "Fewer customers"];

/** Areas offered before any have been used; the form adds every area already on record. */
export const DEFAULT_AREAS = ["Manama", "Muharraq", "Hidd", "Hoora", "Gudabiya", "Budaiya", "Hamad Town", "East Riffa", "Isa Town", "Sitra"];

export const OTHER = "OTHER";

const byCode = (list: Option[]) => new Map(list.map((o) => [o.code, o.label]));
const LABELS = {
  branding: byCode(BRANDING),
  rating: byCode(COVERAGE),
  sign: byCode(SIGN_BOARDS),
  wants: byCode(WANTS_SIGN),
  reason: byCode(MOST_SOLD_REASONS),
  help: byCode(HELP_SELL_MORE),
};

export const brandingLabel = (code: string | null | undefined) => (code ? (LABELS.branding.get(code) ?? code) : "Not answered");
export const ratingLabel = (code: string | null | undefined) => (code ? (LABELS.rating.get(code) ?? code) : "Not answered");
export const signBoardLabel = (code: string | null | undefined) => (code ? (LABELS.sign.get(code) ?? code) : "Not answered");
export const wantsSignLabel = (code: string | null | undefined) => (code ? (LABELS.wants.get(code) ?? code) : "Not answered");
/** A reason code's label, or the reseller's own words as written. */
export const reasonLabel = (value: string | null | undefined) => (value ? (LABELS.reason.get(value) ?? value) : "Not answered");
export const helpLabel = (value: string | null | undefined) => (value ? (LABELS.help.get(value) ?? value) : "Not answered");

export const isReasonCode = (v: string) => LABELS.reason.has(v);
export const isHelpCode = (v: string) => LABELS.help.has(v);

// Free-text answers are grouped into the nearest standard answer for charts,
// while the response itself keeps the reseller's words.
const REASON_GROUPS: [RegExp, string][] = [
  [/only\b.*\b(avai|avil|sold)/i, "ONLY_AVAILABLE"],
  [/demand|customers? (ask|want|prefer)/i, "CUSTOMER_DEMAND"],
  [/network|coverage|signal/i, "NETWORK"],
  [/commi?ss?ion|incentive|margin/i, "COMMISSION"],
  [/package|offer|data|tik ?tok|unlimited|valid|cheap|price|bundle|gb/i, "PACKAGE"],
  [/relation|salesman|support|friend/i, "RELATION"],
  [/easy|activation|fast|quick/i, "EASY_ACTIVATION"],
];

const HELP_GROUPS: [RegExp, string][] = [
  [/exclusive|package|offer|bundle|tik ?tok|unlimited/i, "EXCLUSIVE_PACKAGES"],
  [/commi?ss?ion|incentive|margin/i, "MORE_COMMISSION"],
  [/network|coverage|signal|internet/i, "BETTER_NETWORK"],
  [/device|registration|registeration|mrs|machine/i, "NEW_DEVICE"],
  [/gift|reward|prize/i, "FREE_GIFTS"],
];

function group(value: string | null | undefined, codes: Map<string, string>, rules: [RegExp, string][]): string | null {
  if (!value) return null;
  if (codes.has(value)) return value;
  return rules.find(([re]) => re.test(value))?.[1] ?? OTHER;
}

export const reasonGroup = (v: string | null | undefined) => group(v, LABELS.reason, REASON_GROUPS);
export const helpGroup = (v: string | null | undefined) => group(v, LABELS.help, HELP_GROUPS);

// Chart colours. Ratings read green / amber / red everywhere.
export const RATING_COLORS: Record<string, string> = { GOOD: "#2e9e6b", FAIR: "#f0b429", BAD: "#d64550", [NOT_AVAILABLE]: "#c5cbe0" };
export const BRANDING_COLORS: Record<string, string> = { FULL: "#281f51", GENERIC: "#6fc7ea", NONE: "#e3e6ef" };
export const WANTS_COLORS: Record<string, string> = { YES: "#2e9e6b", NO: "#d64550", NOT_ASKED: "#c5cbe0" };
const CATEGORY_PALETTE = ["#344c98", "#6fc7ea", "#c3d534", "#f6a400", "#e27faf", "#034146", "#9b4291"];
export const REASON_COLORS: Record<string, string> = Object.fromEntries([
  ...MOST_SOLD_REASONS.map((o, i) => [o.code, CATEGORY_PALETTE[i % CATEGORY_PALETTE.length]]),
  [OTHER, "#b4bacb"],
]);
export const HELP_COLORS: Record<string, string> = Object.fromEntries([
  ...HELP_SELL_MORE.map((o, i) => [o.code, CATEGORY_PALETTE[i % CATEGORY_PALETTE.length]]),
  [OTHER, "#b4bacb"],
]);

/** Short wave label for chart axes, from a name like "Wave 2 2026" (gives "W2-26"). */
export function shortWaveName(name: string): string {
  const m = name.match(/w(?:ave)?\s*(\d+)\D{0,12}?(\d{4})/i) ?? name.match(/(\d{4})\D{0,12}?w(?:ave)?\s*(\d+)/i);
  if (!m) return name.trim().slice(0, 12);
  const [wave, year] = /^\d{4}$/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
  return `W${Number(wave)}-${year.slice(2)}`;
}

/** Today's date in Bahrain (UTC+3, no daylight saving), as YYYY-MM-DD. */
export function todayInBahrain(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ---- Answers as the form sends them ----

export type OperatorAnswer = { branding: string | null; sim: boolean; mrs: string | null; coverage: string | null };

export type SurveyAnswers = {
  /** Set when editing an existing response. */
  id?: string;
  waveId: string;
  area: string;
  /** YYYY-MM-DD */
  visitedOn: string;
  shopName: string;
  signBoard: string | null;
  operators: Record<string, OperatorAnswer>;
  mostSold: string | null;
  mostSoldReason: string | null;
  wantsHomeSign: string | null;
  declineCause: string;
  helpSellMore: string | null;
  voice: string;
};

export function blankAnswers(waveId: string, area: string, visitedOn: string): SurveyAnswers {
  return {
    waveId,
    area,
    visitedOn,
    shopName: "",
    signBoard: null,
    operators: Object.fromEntries(SURVEY_OPERATORS.map((op) => [op, { branding: null, sim: false, mrs: null, coverage: null }])),
    mostSold: null,
    mostSoldReason: null,
    wantsHomeSign: null,
    declineCause: "",
    helpSellMore: null,
    voice: "",
  };
}

/** True when the "what would help sell the home brand more" question applies. */
export const asksHelpSellMore = (a: Pick<SurveyAnswers, "operators" | "mostSold">, homeBrand: string) =>
  Boolean(a.operators[homeBrand]?.sim) && a.mostSold !== null && a.mostSold !== homeBrand;

/**
 * The questions that need an answer, as keys the form highlights (for
 * example "branding.Zain" or "mostSold"). Which ones apply depends on the
 * SIMs sold: a device rating only for operators sold, a reason only once
 * the most sold connection is picked.
 */
export function requiredAnswers(a: SurveyAnswers): string[] {
  const keys = ["waveId", "visitedOn", "area", "shopName"];
  for (const op of SURVEY_OPERATORS) keys.push(`branding.${op}`);
  keys.push("signBoard");
  for (const op of SURVEY_OPERATORS) if (a.operators[op]?.sim) keys.push(`mrs.${op}`);
  if (SURVEY_OPERATORS.some((op) => a.operators[op]?.sim)) keys.push("mostSold");
  if (a.mostSold) keys.push("mostSoldReason");
  for (const op of SURVEY_OPERATORS) keys.push(`coverage.${op}`);
  keys.push("wantsHomeSign");
  return keys;
}

function answered(a: SurveyAnswers, key: string): boolean {
  const [field, op] = key.split(".");
  if (op) {
    const o = a.operators[op];
    return Boolean(o && o[field as "branding" | "mrs" | "coverage"]);
  }
  switch (field) {
    case "visitedOn":
      return /^\d{4}-\d{2}-\d{2}$/.test(a.visitedOn);
    case "area":
    case "shopName":
      return Boolean(a[field].trim());
    case "mostSoldReason":
      return Boolean(a.mostSoldReason?.trim());
    default:
      return Boolean(a[field as "waveId" | "signBoard" | "mostSold" | "wantsHomeSign"]);
  }
}

/** The required questions still unanswered. Empty when the answers can be saved. */
export const missingAnswers = (a: SurveyAnswers) => requiredAnswers(a).filter((k) => !answered(a, k));
