import type { Prisma, WaveStatus } from "@prisma/client";
import { prisma } from "../db";
import type { ImportedRow } from "./csv";
import { DEFAULT_AREAS, SURVEY_OPERATORS, type SurveyAnswers } from "./questions";
import type { SurveyRow } from "./analysis";

const norm = (s: string) => s.trim().replace(/\s+/g, " ");
const keyOf = (s: string) => norm(s).toLowerCase();
const DAY = 24 * 60 * 60 * 1000;

export type WaveSummary = {
  id: string;
  name: string;
  shortName: string;
  startsOn: Date;
  endsOn: Date | null;
  status: WaveStatus;
  responses: number;
  areas: number;
};

/** Every wave, oldest first, with how many shops it covered. */
export async function getWaves(): Promise<WaveSummary[]> {
  const [waves, areas] = await Promise.all([
    prisma.surveyWave.findMany({ orderBy: { startsOn: "asc" }, include: { _count: { select: { responses: true } } } }),
    prisma.surveyResponse.groupBy({ by: ["waveId", "area"] }),
  ]);
  return waves.map((w) => ({
    id: w.id,
    name: w.name,
    shortName: w.shortName,
    startsOn: w.startsOn,
    endsOn: w.endsOn,
    status: w.status,
    responses: w._count.responses,
    areas: areas.filter((a) => a.waveId === w.id).length,
  }));
}

/** Areas already on record (from surveys and shops), most used first, then the defaults. */
export async function knownAreas(): Promise<string[]> {
  const [fromSurveys, fromShops] = await Promise.all([
    prisma.surveyResponse.groupBy({ by: ["area"], _count: { _all: true } }),
    prisma.shop.groupBy({ by: ["city"], _count: { _all: true }, where: { city: { not: null } } }),
  ]);
  const uses = new Map<string, { name: string; n: number }>();
  const add = (name: string | null, n: number) => {
    if (!name?.trim()) return;
    const k = keyOf(name);
    const e = uses.get(k);
    if (e) e.n += n;
    else uses.set(k, { name: norm(name), n });
  };
  fromSurveys.forEach((r) => add(r.area, r._count._all * 3));
  fromShops.forEach((r) => add(r.city, r._count._all));
  DEFAULT_AREAS.forEach((a) => add(a, 0));
  return [...uses.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name);
}

/** The spelling already on record for an area, so "budaiya " and "Budaiya" count as one. */
export function canonicalArea(area: string, known: string[]): string {
  const k = keyOf(area);
  return known.find((a) => keyOf(a) === k) ?? norm(area);
}

type ShopRef = { id: string; name: string; city: string | null };

/** The shop a survey is about: same name in the same area, or a same-named shop with no area yet. */
function pickShop(candidates: ShopRef[], area: string): ShopRef | null {
  const sameArea = candidates.find((s) => s.city !== null && keyOf(s.city) === keyOf(area));
  if (sameArea) return sameArea;
  const noArea = candidates.filter((s) => !s.city);
  return noArea.length === 1 ? noArea[0] : null;
}

async function shopFor(name: string, area: string): Promise<string> {
  const candidates = await prisma.shop.findMany({
    where: { name: { equals: norm(name), mode: "insensitive" } },
    select: { id: true, name: true, city: true },
    orderBy: { createdAt: "asc" },
  });
  const found = pickShop(candidates, area);
  if (found) {
    if (!found.city) await prisma.shop.update({ where: { id: found.id }, data: { city: area } });
    return found.id;
  }
  return (await prisma.shop.create({ data: { name: norm(name), city: area } })).id;
}

const bahrainDay = (d: Date) => new Date(d.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Visit time for a date picked in the form: the time already on record when
 * the date is unchanged, now for today, else midday Bahrain time that day.
 */
function visitTime(day: string, existing?: Date): Date {
  if (existing && bahrainDay(existing) === day) return existing;
  if (day === bahrainDay(new Date())) return new Date();
  return new Date(`${day}T09:00:00.000Z`);
}

const nullIfBlank = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

function responseData(a: SurveyAnswers, homeBrand: string) {
  const helpApplies = Boolean(a.operators[homeBrand]?.sim) && a.mostSold !== null && a.mostSold !== homeBrand;
  return {
    signBoard: a.signBoard!,
    mostSold: a.mostSold,
    mostSoldReason: a.mostSold ? nullIfBlank(a.mostSoldReason) : null,
    wantsHomeSign: a.wantsHomeSign,
    declineCause: nullIfBlank(a.declineCause),
    helpSellMore: helpApplies ? nullIfBlank(a.helpSellMore) : null,
    voice: nullIfBlank(a.voice),
  };
}

const operatorRows = (a: SurveyAnswers) =>
  SURVEY_OPERATORS.map((op) => {
    const o = a.operators[op];
    return { operator: op, branding: o.branding ?? "NONE", simAvailable: o.sim, mrs: o.sim ? o.mrs : null, coverage: o.coverage };
  });

export type SaveResult = { ok: true; id: string; created: boolean } | { ok: false; error: string };

/**
 * Saves one shop's answers. A shop has one set of answers per wave, so
 * answering a shop again in the same wave replaces its earlier answers.
 */
export async function saveSurveyAnswers(a: SurveyAnswers, userId: string, homeBrand: string): Promise<SaveResult> {
  const wave = await prisma.surveyWave.findUnique({ where: { id: a.waveId } });
  if (!wave) return { ok: false, error: "That survey wave no longer exists. Pick another one." };
  const area = canonicalArea(a.area, await knownAreas());
  const shopId = await shopFor(a.shopName, area);
  const before = a.id ? await prisma.surveyResponse.findUnique({ where: { id: a.id }, select: { visitedAt: true } }) : null;
  const data = { ...responseData(a, homeBrand), area, visitedAt: visitTime(a.visitedOn, before?.visitedAt) };

  const clash = await prisma.surveyResponse.findUnique({ where: { waveId_shopId: { waveId: a.waveId, shopId } }, select: { id: true } });
  if (a.id) {
    if (clash && clash.id !== a.id) return { ok: false, error: `${norm(a.shopName)} already has answers in ${wave.name}. Edit those instead.` };
    await prisma.surveyResponse.update({
      where: { id: a.id },
      data: { ...data, waveId: a.waveId, shopId, operators: { deleteMany: {}, create: operatorRows(a) } },
    });
    return { ok: true, id: a.id, created: false };
  }
  if (clash) {
    await prisma.surveyResponse.update({
      where: { id: clash.id },
      data: { ...data, submittedById: userId, source: "APP", operators: { deleteMany: {}, create: operatorRows(a) } },
    });
    return { ok: true, id: clash.id, created: false };
  }
  const created = await prisma.surveyResponse.create({
    data: { ...data, waveId: a.waveId, shopId, submittedById: userId, source: "APP", operators: { create: operatorRows(a) } },
  });
  return { ok: true, id: created.id, created: true };
}

/** Removes shops left with no audits and no survey answers. */
export async function dropEmptyShops(shopIds?: string[]) {
  await prisma.shop.deleteMany({
    where: { ...(shopIds ? { id: { in: shopIds } } : {}), submissions: { none: {} }, surveys: { none: {} } },
  });
}

const rowInclude = {
  operators: true,
  shop: { select: { name: true, code: true } },
  submittedBy: { select: { name: true } },
} satisfies Prisma.SurveyResponseInclude;

type ResponseWithAll = Prisma.SurveyResponseGetPayload<{ include: typeof rowInclude }>;

export function toSurveyRow(r: ResponseWithAll): SurveyRow {
  return {
    id: r.id,
    waveId: r.waveId,
    shopId: r.shopId,
    shopName: r.shop.name,
    shopCode: r.shop.code,
    area: r.area,
    visitedAt: r.visitedAt,
    signBoard: r.signBoard,
    mostSold: r.mostSold,
    mostSoldReason: r.mostSoldReason,
    wantsHomeSign: r.wantsHomeSign,
    declineCause: r.declineCause,
    helpSellMore: r.helpSellMore,
    voice: r.voice,
    by: r.submittedBy?.name ?? null,
    byId: r.submittedById,
    source: r.source,
    ops: Object.fromEntries(r.operators.map((o) => [o.operator, { branding: o.branding, sim: o.simAvailable, mrs: o.mrs, coverage: o.coverage }])),
  };
}

export async function getSurveyRows(where: Prisma.SurveyResponseWhereInput, take?: number): Promise<SurveyRow[]> {
  const rows = await prisma.surveyResponse.findMany({ where, include: rowInclude, orderBy: { visitedAt: "desc" }, take });
  return rows.map(toSurveyRow);
}

export async function getSurveyResponse(id: string) {
  return prisma.surveyResponse.findUnique({ where: { id }, include: { ...rowInclude, wave: true } });
}

/** A stored response as form answers, for editing. */
export function answersOf(r: ResponseWithAll): SurveyAnswers {
  return {
    id: r.id,
    waveId: r.waveId,
    area: r.area,
    visitedOn: bahrainDay(r.visitedAt),
    shopName: r.shop.name,
    signBoard: r.signBoard,
    operators: Object.fromEntries(
      SURVEY_OPERATORS.map((op) => {
        const o = r.operators.find((x) => x.operator === op);
        return [op, { branding: o?.branding ?? null, sim: o?.simAvailable ?? false, mrs: o?.mrs ?? null, coverage: o?.coverage ?? null }];
      }),
    ),
    mostSold: r.mostSold,
    mostSoldReason: r.mostSoldReason,
    wantsHomeSign: r.wantsHomeSign,
    declineCause: r.declineCause ?? "",
    helpSellMore: r.helpSellMore,
    voice: r.voice ?? "",
  };
}

// ---- Import ----

export type ImportOutcome = {
  added: number;
  updated: number;
  unchanged: number;
  newShops: number;
  /** Rows for a shop that appears more than once in the file (the latest answers are kept). */
  repeated: number;
  areas: { area: string; rows: number }[];
  firstVisit: Date | null;
  lastVisit: Date | null;
};

/**
 * Imports parsed CSV rows into a wave (or, with dryRun, works out what an
 * import would do without saving anything). Rows are applied oldest first,
 * so when a shop appears twice its latest answers win. A row imported
 * before (same fingerprint) is left alone.
 */
export async function importSurveyRows(waveId: string, rows: ImportedRow[], dryRun: boolean): Promise<ImportOutcome> {
  const wave = await prisma.surveyWave.findUniqueOrThrow({ where: { id: waveId } });
  const [shops, existing, areasKnown] = await Promise.all([
    prisma.shop.findMany({ select: { id: true, name: true, city: true }, orderBy: { createdAt: "asc" } }),
    prisma.surveyResponse.findMany({ where: { waveId }, select: { id: true, shopId: true, importKey: true } }),
    knownAreas(),
  ]);
  const byName = new Map<string, ShopRef[]>();
  for (const s of shops) byName.set(keyOf(s.name), [...(byName.get(keyOf(s.name)) ?? []), s]);
  const responses = new Map(existing.map((r) => [r.shopId, r]));
  const fallbackVisit = new Date(wave.startsOn.getTime() + 9 * 60 * 60 * 1000);

  const sorted = [...rows].sort((a, b) => (a.visitedAt?.getTime() ?? 0) - (b.visitedAt?.getTime() ?? 0));
  const outcome: ImportOutcome = { added: 0, updated: 0, unchanged: 0, newShops: 0, repeated: 0, areas: [], firstVisit: null, lastVisit: null };
  const areaRows = new Map<string, number>();
  const seen = new Set<string>();
  const known = [...areasKnown];

  for (const row of sorted) {
    const area = canonicalArea(row.area, known);
    if (!known.some((k) => keyOf(k) === keyOf(area))) known.push(area);
    areaRows.set(area, (areaRows.get(area) ?? 0) + 1);
    const visitedAt = row.visitedAt ?? fallbackVisit;
    if (!outcome.firstVisit || visitedAt < outcome.firstVisit) outcome.firstVisit = visitedAt;
    if (!outcome.lastVisit || visitedAt > outcome.lastVisit) outcome.lastVisit = visitedAt;

    let shop = pickShop(byName.get(keyOf(row.shopName)) ?? [], area);
    if (!shop) {
      shop = dryRun
        ? { id: `new:${keyOf(row.shopName)}|${keyOf(area)}`, name: norm(row.shopName), city: area }
        : await prisma.shop.create({ data: { name: norm(row.shopName), city: area }, select: { id: true, name: true, city: true } });
      byName.set(keyOf(row.shopName), [...(byName.get(keyOf(row.shopName)) ?? []), shop]);
      outcome.newShops++;
    } else if (!shop.city && !dryRun) {
      await prisma.shop.update({ where: { id: shop.id }, data: { city: area } });
      shop.city = area;
    }
    if (seen.has(shop.id)) outcome.repeated++;
    seen.add(shop.id);

    const current = responses.get(shop.id);
    if (current?.importKey === row.key) {
      outcome.unchanged++;
      continue;
    }
    const data = {
      area,
      visitedAt,
      signBoard: row.signBoard,
      mostSold: row.mostSold,
      mostSoldReason: row.mostSoldReason,
      wantsHomeSign: row.wantsHomeSign,
      declineCause: row.declineCause,
      helpSellMore: row.helpSellMore,
      voice: row.voice,
      source: "IMPORT",
      importKey: row.key,
    };
    const ops = SURVEY_OPERATORS.map((op) => ({
      operator: op,
      branding: row.operators[op].branding,
      simAvailable: row.operators[op].sim,
      mrs: row.operators[op].mrs,
      coverage: row.operators[op].coverage,
    }));
    if (current) {
      outcome.updated++;
      if (!dryRun) await prisma.surveyResponse.update({ where: { id: current.id }, data: { ...data, operators: { deleteMany: {}, create: ops } } });
      responses.set(shop.id, { ...current, importKey: row.key });
    } else {
      outcome.added++;
      if (!dryRun) {
        const created = await prisma.surveyResponse.create({ data: { ...data, waveId, shopId: shop.id, operators: { create: ops } }, select: { id: true } });
        responses.set(shop.id, { id: created.id, shopId: shop.id, importKey: row.key });
      } else responses.set(shop.id, { id: "new", shopId: shop.id, importKey: row.key });
    }
  }
  outcome.areas = [...areaRows.entries()].map(([area, n]) => ({ area, rows: n })).sort((a, b) => b.rows - a.rows);
  return outcome;
}

/** Wave dates as "May to Aug 2026". */
export function wavePeriod(w: { startsOn: Date; endsOn: Date | null }): string {
  const tz = process.env.TZ || "Asia/Bahrain";
  const month = (d: Date, year: boolean) => d.toLocaleDateString("en-GB", { month: "short", ...(year ? { year: "numeric" } : {}), timeZone: tz });
  if (!w.endsOn) return `From ${w.startsOn.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: tz })}`;
  const sameYear = w.startsOn.getUTCFullYear() === w.endsOn.getUTCFullYear();
  if (Math.abs(w.endsOn.getTime() - w.startsOn.getTime()) < 32 * DAY && w.startsOn.getUTCMonth() === w.endsOn.getUTCMonth()) return month(w.startsOn, true);
  return `${month(w.startsOn, !sameYear)} to ${month(w.endsOn, true)}`;
}
