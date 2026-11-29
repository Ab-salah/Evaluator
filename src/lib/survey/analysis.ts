import { helpGroup, NOT_AVAILABLE, reasonGroup, SURVEY_OPERATORS } from "./questions";
import { themesOf } from "./themes";

// Turns survey answers into the numbers on the survey report. Pure functions
// over plain rows, so the same maths serves the page, the exports and tests.

export type SurveyRow = {
  id: string;
  waveId: string;
  shopId: string;
  shopName: string;
  shopCode: string | null;
  area: string;
  visitedAt: Date;
  signBoard: string;
  mostSold: string | null;
  mostSoldReason: string | null;
  wantsHomeSign: string | null;
  declineCause: string | null;
  helpSellMore: string | null;
  voice: string | null;
  by: string | null;
  byId: string | null;
  source: string;
  ops: Record<string, { branding: string; sim: boolean; mrs: string | null; coverage: string | null }>;
};

/** Answer code to number of shops. */
export type Tally = Record<string, number>;

export type WaveStats = {
  shops: number;
  areas: Tally;
  /** Shops selling each operator's SIMs. */
  sim: Tally;
  /** Shops with any branding of each operator (full or generic). */
  branded: Tally;
  branding: Record<string, Tally>;
  signBoards: Tally;
  mrs: Record<string, Tally>;
  mostSold: Tally;
  /** Per most sold operator: why it sells most (grouped answers). */
  reasons: Record<string, Tally>;
  coverage: Record<string, Tally>;
  wantsSign: Tally;
  help: Tally;
  /** Shops whose comments touch each theme. */
  themes: Tally;
};

const bump = (t: Tally, k: string | null | undefined, n = 1) => {
  if (k) t[k] = (t[k] ?? 0) + n;
};
const perOperator = (): Record<string, Tally> => Object.fromEntries(SURVEY_OPERATORS.map((op) => [op, {}]));

export function waveStats(rows: SurveyRow[]): WaveStats {
  const s: WaveStats = {
    shops: rows.length,
    areas: {},
    sim: {},
    branded: {},
    branding: perOperator(),
    signBoards: {},
    mrs: perOperator(),
    mostSold: {},
    reasons: perOperator(),
    coverage: perOperator(),
    wantsSign: {},
    help: {},
    themes: {},
  };
  for (const r of rows) {
    bump(s.areas, r.area);
    bump(s.signBoards, r.signBoard);
    bump(s.mostSold, r.mostSold);
    if (r.mostSold) bump((s.reasons[r.mostSold] ??= {}), reasonGroup(r.mostSoldReason));
    bump(s.wantsSign, r.wantsHomeSign);
    bump(s.help, helpGroup(r.helpSellMore));
    for (const t of themesOf(r.voice, r.declineCause)) bump(s.themes, t);
    for (const op of SURVEY_OPERATORS) {
      const o = r.ops[op];
      if (!o) continue;
      if (o.sim) bump(s.sim, op);
      if (o.branding === "FULL" || o.branding === "GENERIC") bump(s.branded, op);
      bump(s.branding[op], o.branding);
      bump(s.mrs[op], o.mrs);
      bump(s.coverage[op], o.coverage);
    }
  }
  return s;
}

export const total = (t: Tally, keys?: string[]) => (keys ?? Object.keys(t)).reduce((n, k) => n + (t[k] ?? 0), 0);

/** Whole-number percentage, or null when there is nothing to divide by. */
export const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : null);

/** Share of one answer among the answers given (optionally leaving some answers out). */
export function shareOf(t: Tally, key: string, exclude: string[] = []): number | null {
  const keys = Object.keys(t).filter((k) => !exclude.includes(k));
  return pct(t[key] ?? 0, total(t, keys));
}

/** Percentage-point change, or null without a previous figure. */
export const change = (now: number | null, before: number | null) => (now === null || before === null ? null : now - before);

/** The headline figures for an operator in one wave. */
export function operatorKpis(s: WaveStats, op: string) {
  return {
    sim: pct(s.sim[op] ?? 0, s.shops),
    branded: pct(s.branded[op] ?? 0, s.shops),
    mostSold: shareOf(s.mostSold, op),
    mrsGood: shareOf(s.mrs[op] ?? {}, "GOOD"),
    coverageGood: shareOf(s.coverage[op] ?? {}, "GOOD", [NOT_AVAILABLE]),
    signBoards: s.signBoards[op] ?? 0,
  };
}

export type FollowUp = { row: SurveyRow; note: string };

/** Shops the home brand's team should act on, by reason. */
export function followUps(rows: SurveyRow[], homeBrand: string) {
  const sorted = [...rows].sort((a, b) => a.area.localeCompare(b.area) || a.shopName.localeCompare(b.shopName));
  const device = (r: SurveyRow) => themesOf(r.voice, r.declineCause).includes("device");
  return {
    /** Sells no home-brand SIMs at all. */
    noSims: sorted.filter((r) => r.ops[homeBrand] && !r.ops[homeBrand].sim).map((r) => ({ row: r, note: r.voice ?? `Sells ${SURVEY_OPERATORS.filter((op) => r.ops[op]?.sim).join(", ") || "no SIMs"}` })),
    /** Asked for a registration device, or rated the home brand's device badly. */
    devices: sorted
      .filter((r) => device(r) || r.ops[homeBrand]?.mrs === "BAD")
      .map((r) => ({ row: r, note: r.voice ?? `${homeBrand} device rated bad` })),
    /** Would take a home-brand sign board and doesn't have one. */
    wantSign: sorted.filter((r) => r.wantsHomeSign === "YES" && r.signBoard !== homeBrand).map((r) => ({ row: r, note: `Sign board now: ${r.signBoard === "NON_TELECOM" ? "non-telecom" : r.signBoard}` })),
  };
}

export type AreaLine = {
  area: string;
  shops: number;
  sim: number | null;
  branded: number | null;
  full: number | null;
  mostSold: Record<string, number | null>;
  mrsGood: number | null;
  coverageGood: number | null;
};

/** One line per area for the home brand, plus each operator's most sold share. */
export function areaBreakdown(rows: SurveyRow[], homeBrand: string): AreaLine[] {
  const byArea = new Map<string, SurveyRow[]>();
  for (const r of rows) byArea.set(r.area, [...(byArea.get(r.area) ?? []), r]);
  return [...byArea.entries()]
    .map(([area, list]) => {
      const s = waveStats(list);
      const k = operatorKpis(s, homeBrand);
      return {
        area,
        shops: list.length,
        sim: k.sim,
        branded: k.branded,
        full: pct(s.branding[homeBrand]?.FULL ?? 0, list.length),
        mostSold: Object.fromEntries(SURVEY_OPERATORS.map((op) => [op, shareOf(s.mostSold, op)])),
        mrsGood: k.mrsGood,
        coverageGood: k.coverageGood,
      };
    })
    .sort((a, b) => b.shops - a.shops || a.area.localeCompare(b.area));
}

// ---- Shop by shop changes between two waves ----

export type ShopChange = { shopId: string; shopName: string; area: string; responseId: string; detail: string };

export type WaveChanges = {
  /** Shops answered in both waves. */
  compared: number;
  simGained: ShopChange[];
  simLost: ShopChange[];
  soldWon: ShopChange[];
  soldLost: ShopChange[];
  brandingUp: ShopChange[];
  brandingDown: ShopChange[];
  deviceBetter: ShopChange[];
  deviceWorse: ShopChange[];
};

const BRAND_RANK: Record<string, number> = { NONE: 0, GENERIC: 1, FULL: 2 };
const RATING_RANK: Record<string, number> = { BAD: 0, FAIR: 1, GOOD: 2 };
const word = (code: string) => code.charAt(0) + code.slice(1).toLowerCase();

/** What changed for the home brand at each shop answered in both waves. */
export function waveChanges(cur: SurveyRow[], prev: SurveyRow[], home: string): WaveChanges {
  const before = new Map(prev.map((r) => [r.shopId, r]));
  const out: WaveChanges = { compared: 0, simGained: [], simLost: [], soldWon: [], soldLost: [], brandingUp: [], brandingDown: [], deviceBetter: [], deviceWorse: [] };
  const sorted = [...cur].sort((a, b) => a.area.localeCompare(b.area) || a.shopName.localeCompare(b.shopName));
  for (const r of sorted) {
    const p = before.get(r.shopId);
    if (!p) continue;
    out.compared++;
    const item = (detail: string): ShopChange => ({ shopId: r.shopId, shopName: r.shopName, area: r.area, responseId: r.id, detail });
    const now = r.ops[home];
    const then = p.ops[home];
    if (now && then) {
      if (now.sim && !then.sim) out.simGained.push(item(`Now sells ${home}`));
      if (!now.sim && then.sim) out.simLost.push(item(`Sells ${SURVEY_OPERATORS.filter((op) => r.ops[op]?.sim).join(", ") || "no SIMs"} now`));
      const b0 = BRAND_RANK[then.branding] ?? 0;
      const b1 = BRAND_RANK[now.branding] ?? 0;
      if (b1 > b0) out.brandingUp.push(item(`${word(then.branding)} to ${word(now.branding)}`));
      if (b1 < b0) out.brandingDown.push(item(`${word(then.branding)} to ${word(now.branding)}`));
      if (now.mrs && then.mrs && RATING_RANK[now.mrs] !== RATING_RANK[then.mrs]) {
        (RATING_RANK[now.mrs] > RATING_RANK[then.mrs] ? out.deviceBetter : out.deviceWorse).push(item(`${word(then.mrs)} to ${word(now.mrs)}`));
      }
    }
    if (r.mostSold === home && p.mostSold && p.mostSold !== home) out.soldWon.push(item(`Was ${p.mostSold}`));
    if (p.mostSold === home && r.mostSold && r.mostSold !== home) out.soldLost.push(item(`Now ${r.mostSold}`));
  }
  return out;
}

// ---- The KPI table behind the charts, one column per wave ----

export type KpiRow = { section: string; metric: string; operator: string; values: (number | null)[] };

/** Every figure the report charts, per wave, as percentages unless the metric says otherwise. */
export function kpiTable(waves: WaveStats[], options: { reasons: { code: string; label: string }[]; help: { code: string; label: string }[]; themes: { key: string; label: string }[]; home: string }): KpiRow[] {
  const rows: KpiRow[] = [];
  const add = (section: string, metric: string, operator: string, f: (s: WaveStats) => number | null) =>
    rows.push({ section, metric, operator, values: waves.map((s) => (s.shops === 0 ? null : f(s))) });
  add("Coverage", "Shops covered (number)", "", (s) => s.shops);
  for (const op of SURVEY_OPERATORS) add("Availability", "SIMs available", op, (s) => pct(s.sim[op] ?? 0, s.shops));
  for (const op of SURVEY_OPERATORS) add("Branding", "Any branding", op, (s) => pct(s.branded[op] ?? 0, s.shops));
  for (const op of SURVEY_OPERATORS) add("Branding", "Full branding", op, (s) => pct(s.branding[op]?.FULL ?? 0, s.shops));
  for (const op of SURVEY_OPERATORS) add("Branding", "Generic branding", op, (s) => pct(s.branding[op]?.GENERIC ?? 0, s.shops));
  for (const op of SURVEY_OPERATORS) add("Branding", "Sign boards (number)", op, (s) => s.signBoards[op] ?? 0);
  add("Branding", "Non-telecom sign boards (number)", "", (s) => s.signBoards.NON_TELECOM ?? 0);
  for (const op of SURVEY_OPERATORS)
    for (const r of ["GOOD", "FAIR", "BAD"]) add("Registration device", `Rated ${word(r).toLowerCase()}`, op, (s) => shareOf(s.mrs[op] ?? {}, r));
  for (const op of SURVEY_OPERATORS) add("Sales", "Most sold connection", op, (s) => shareOf(s.mostSold, op));
  for (const op of SURVEY_OPERATORS)
    for (const r of options.reasons) add("Sales", `Why it sells most: ${r.label}`, op, (s) => (total(s.reasons[op] ?? {}) ? shareOf(s.reasons[op] ?? {}, r.code) : null));
  for (const op of SURVEY_OPERATORS)
    for (const r of ["GOOD", "FAIR", "BAD"]) add("Network", `Coverage rated ${word(r).toLowerCase()}`, op, (s) => shareOf(s.coverage[op] ?? {}, r, [NOT_AVAILABLE]));
  for (const w of [["YES", "Yes"], ["NO", "No"], ["NOT_ASKED", "Did not ask"]]) add(options.home, `Would like a ${options.home} sign board: ${w[1]}`, "", (s) => shareOf(s.wantsSign, w[0]));
  for (const h of options.help) add(options.home, `Would help sell ${options.home} more: ${h.label}`, "", (s) => (total(s.help) ? shareOf(s.help, h.code) : null));
  for (const t of options.themes) add("Voice of reseller", `Shops raising: ${t.label}`, "", (s) => pct(s.themes[t.key] ?? 0, s.shops));
  return rows;
}
