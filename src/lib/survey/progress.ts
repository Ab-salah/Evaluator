import { prisma } from "../db";
import { todayInBahrain } from "./questions";

// How far a wave has got: which shops from the previous wave have been
// surveyed again, which are still to visit, and who has done how many.

export type ToVisit = { shopId: string; shopName: string; area: string; lastVisitedAt: Date; lastMostSold: string | null; lastBy: string | null };
export type AreaProgress = { area: string; done: number; expected: number; revisited: number; newShops: number };
export type RepProgress = { name: string; shops: number; today: number; lastAt: Date };

export type WaveProgress = {
  wave: { id: string; name: string; shortName: string; status: "OPEN" | "CLOSED" };
  previous: { id: string; name: string; shortName: string } | null;
  /** Shops answered in this wave. */
  done: number;
  /** Shops answered in the previous wave. */
  expected: number;
  /** Of those, the ones answered again in this wave. */
  revisited: number;
  /** Shops answered in this wave that weren't in the previous one. */
  newShops: number;
  toVisit: ToVisit[];
  areas: AreaProgress[];
  reps: RepProgress[];
};

const bahrainDay = (d: Date) => new Date(d.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

export async function waveProgress(waveId: string): Promise<WaveProgress | null> {
  const wave = await prisma.surveyWave.findUnique({ where: { id: waveId } });
  if (!wave) return null;
  const previous = await prisma.surveyWave.findFirst({
    where: { startsOn: { lt: wave.startsOn }, responses: { some: {} } },
    orderBy: { startsOn: "desc" },
  });
  const [now, before] = await Promise.all([
    prisma.surveyResponse.findMany({
      where: { waveId },
      select: { shopId: true, area: true, visitedAt: true, source: true, submittedBy: { select: { name: true } } },
    }),
    previous
      ? prisma.surveyResponse.findMany({
          where: { waveId: previous.id },
          select: { shopId: true, area: true, visitedAt: true, mostSold: true, shop: { select: { name: true } }, submittedBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const doneIds = new Set(now.map((r) => r.shopId));
  const beforeIds = new Set(before.map((r) => r.shopId));
  const toVisit = before
    .filter((r) => !doneIds.has(r.shopId))
    .map((r) => ({ shopId: r.shopId, shopName: r.shop.name, area: r.area, lastVisitedAt: r.visitedAt, lastMostSold: r.mostSold, lastBy: r.submittedBy?.name ?? null }))
    .sort((a, b) => a.area.localeCompare(b.area) || a.shopName.localeCompare(b.shopName));

  const areas = new Map<string, AreaProgress>();
  const area = (name: string) => {
    let a = areas.get(name.toLowerCase());
    if (!a) areas.set(name.toLowerCase(), (a = { area: name, done: 0, expected: 0, revisited: 0, newShops: 0 }));
    return a;
  };
  for (const r of before) area(r.area).expected++;
  for (const r of now) {
    const a = area(r.area);
    a.done++;
    if (beforeIds.has(r.shopId)) a.revisited++;
    else a.newShops++;
  }

  const today = todayInBahrain();
  const reps = new Map<string, RepProgress>();
  for (const r of now) {
    const name = r.submittedBy?.name ?? (r.source === "IMPORT" ? "Imported from a CSV" : "Former user");
    const rep = reps.get(name) ?? { name, shops: 0, today: 0, lastAt: r.visitedAt };
    rep.shops++;
    if (bahrainDay(r.visitedAt) === today) rep.today++;
    if (r.visitedAt > rep.lastAt) rep.lastAt = r.visitedAt;
    reps.set(name, rep);
  }

  const revisited = now.filter((r) => beforeIds.has(r.shopId)).length;
  return {
    wave: { id: wave.id, name: wave.name, shortName: wave.shortName, status: wave.status },
    previous: previous ? { id: previous.id, name: previous.name, shortName: previous.shortName } : null,
    done: now.length,
    expected: before.length,
    revisited,
    newShops: now.length - revisited,
    toVisit,
    areas: [...areas.values()].sort((a, b) => b.expected + b.done - (a.expected + a.done) || a.area.localeCompare(b.area)),
    reps: [...reps.values()].sort((a, b) => b.shops - a.shops),
  };
}
