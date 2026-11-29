import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HOME_BRAND } from "../action-plan";
import { NON_TELECOM, NOT_AVAILABLE, shortWaveName } from "../survey/questions";
import { commentaryInputs } from "../survey/commentary";
import { DEMO_SHOPS, DEMO_USERS, type DemoUserKey } from "./catalog";

// Sample reseller survey waves for demo mode: five waves of made-up shops
// across Bahrain, drawn from fixed odds per wave so the report shows real
// looking trends (stc pulling ahead on sales, Zain's ageing registration
// device, a rising call for new devices). Same output on every run.

const AREAS: [string, number][] = [
  ["Manama", 24],
  ["Muharraq", 16],
  ["Hidd", 10],
  ["Hoora", 11],
  ["Gudabiya", 11],
  ["Budaiya", 12],
  ["Hamad Town", 7],
  ["East Riffa", 11],
];

const FIRST = [
  "Al Amal", "Al Bahar", "Al Fanar", "Al Hilal", "Al Jazeera", "Al Manara", "Al Masa", "Al Nakheel", "Al Rawda", "Al Sahil",
  "Al Taj", "Al Yasmin", "Bright Star", "Crescent", "Delta", "Falcon", "Fast Link", "Green Line", "Horizon", "Island",
  "Jewel", "Lulu", "Marina", "Metro", "Nova", "Oasis", "Orbit", "Palm", "Pioneer", "Royal Line", "Silver Star", "Sun City",
  "Swift", "Top Line", "Tower", "Unity", "Venus", "Zenith", "Coral", "Dana", "Gulf Pearl", "Saffron", "Cedar", "Amber",
  "Mirage", "Al Bustan", "Al Wefaq",
];
const SECOND = ["Mobile", "Phones", "Communication", "Telecom", "Electronics", "Trading", "Mobile Center", "Phone House"];

/** Odds per wave, oldest first. */
const W = {
  sim: { Zain: [0.95, 0.92, 0.9, 0.89, 0.9], stc: [0.94, 0.97, 0.99, 1, 1], Batelco: [0.9, 0.92, 0.93, 0.9, 0.88] },
  branded: { Zain: [0.95, 0.94, 0.95, 0.96, 0.96], stc: [0.9, 0.92, 0.94, 0.95, 0.95], Batelco: [0.92, 0.9, 0.88, 0.85, 0.83] },
  full: { Zain: [0.22, 0.23, 0.24, 0.25, 0.27], stc: [0.4, 0.43, 0.42, 0.36, 0.37], Batelco: [0.19, 0.2, 0.21, 0.23, 0.3] },
  mrs: {
    Zain: [[0.97, 0.03, 0], [0.94, 0.06, 0], [0.8, 0.17, 0.03], [0.68, 0.24, 0.08], [0.61, 0.28, 0.11]],
    stc: [[0.86, 0.14, 0], [0.85, 0.13, 0.02], [0.9, 0.09, 0.01], [0.94, 0.06, 0], [0.95, 0.05, 0]],
    Batelco: [[0.94, 0.05, 0.01], [0.89, 0.09, 0.02], [0.85, 0.13, 0.02], [0.82, 0.17, 0.01], [0.8, 0.18, 0.02]],
  },
  sold: { stc: [0.55, 0.62, 0.7, 0.71, 0.72], Zain: [0.25, 0.23, 0.17, 0.16, 0.15], Batelco: [0.2, 0.15, 0.13, 0.13, 0.13] },
  coverage: { Zain: [0.22, 0.68, 0.1], stc: [0.8, 0.18, 0.02], Batelco: [0.55, 0.4, 0.05] },
  sign: { [NON_TELECOM]: 0.7, Zain: 0.08, stc: 0.12, Batelco: 0.1 },
};
const OPS = ["Zain", "stc", "Batelco"] as const;
type Op = (typeof OPS)[number];

const REASONS: Record<Op, (w: number) => [string, number][]> = {
  stc: () => [["CUSTOMER_DEMAND", 0.74], ["NETWORK", 0.12], ["COMMISSION", 0.06], ["PACKAGE", 0.06], ["EASY_ACTIVATION", 0.02]],
  Zain: (w) => [["RELATION", 0.45 - w * 0.04], ["CUSTOMER_DEMAND", 0.3], ["NETWORK", [0, 0, 0.05, 0.1, 0.15][w]], ["PACKAGE", 0.1], ["COMMISSION", 0.05]],
  Batelco: (w) => [["COMMISSION", w === 1 ? 0.5 : 0.25], ["CUSTOMER_DEMAND", 0.3], ["PACKAGE", 0.2], ["NETWORK", 0.15]],
};
const HELP = (w: number): [string, number][] => [
  ["EXCLUSIVE_PACKAGES", 0.45],
  ["MORE_COMMISSION", 0.25],
  ["BETTER_NETWORK", 0.18],
  ["FREE_GIFTS", 0.06],
  ["NEW_DEVICE", [0, 0.02, 0.06, 0.12, 0.18][w]],
];
// What resellers say, by theme, with how often each theme comes up per wave.
const VOICES: { weight: number[]; lines: string[] }[] = [
  {
    weight: [0.15, 0.2, 0.3, 0.36, 0.42],
    lines: [
      "Need a Zain registration device, ours stopped working.",
      "The Zain registration device is old and slow compared to the others.",
      "Zain device battery dies before noon.",
      "stc lets us register on any phone; Zain still needs its own device.",
    ],
  },
  {
    weight: [0.3, 0.3, 0.26, 0.22, 0.2],
    lines: ["Commission on Zain lines is too low.", "We get 1 BD on the GCC package from Zain and 2 BD from stc."],
  },
  {
    weight: [0.2, 0.2, 0.2, 0.2, 0.18],
    lines: ["Customers ask for unlimited TikTok like stc has.", "Please give resellers exclusive offers to sell."],
  },
  { weight: [0.15, 0.12, 0.1, 0.1, 0.1], lines: ["Zain internet is weak in this area.", "Customers complain about Zain signal indoors."] },
  { weight: [0, 0, 0.05, 0.1, 0.12], lines: ["Targets go up every month and are hard to reach."] },
  { weight: [0, 0, 0.05, 0.08, 0.1], lines: ["Outdoor kiosks nearby are taking our customers."] },
  { weight: [0.1, 0.1, 0.08, 0.06, 0.05], lines: ["Nobody from Zain has visited us for months."] },
];
const DECLINE = ["Packages are expensive", "Outdoor kiosks nearby", "Fewer customers since the summer", "Low commission"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Repeatable random number in [0, 1) for a key. */
function rnd(...key: (string | number)[]) {
  let a = hash(key.join("|"));
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function weighted<T>(options: [T, number][], u: number): T {
  const sum = options.reduce((n, [, w]) => n + w, 0);
  let acc = 0;
  for (const [v, w] of options) {
    acc += w / sum;
    if (u < acc) return v;
  }
  return options[options.length - 1][0];
}

/** The last five waves up to today: three a year, Jan to Apr, May to Aug, Sep to Dec. */
function demoWaves(now: Date) {
  const waves: { name: string; startsOn: Date; endsOn: Date }[] = [];
  let year = now.getUTCFullYear();
  let n = Math.floor(now.getUTCMonth() / 4) + 1;
  for (let i = 0; i < 5; i++) {
    const name = `Wave ${n} ${year}`;
    waves.unshift({ name, startsOn: new Date(Date.UTC(year, (n - 1) * 4, 1)), endsOn: new Date(Date.UTC(year, n * 4, 0)) });
    n--;
    if (n === 0) {
      n = 3;
      year--;
    }
  }
  return waves;
}

export async function seedSurveys(users: Record<DemoUserKey, string>) {
  const now = new Date();
  const waves = demoWaves(now);
  const reps: DemoUserKey[] = ["ali", "fatima", "hussain"];

  // Survey shops: the photo-audited demo shops in the surveyed areas, plus made-up ones.
  const areaNames = AREAS.map(([a]) => a);
  const linked = await prisma.shop.findMany({
    where: { code: { in: DEMO_SHOPS.map((s) => s.code) }, city: { in: areaNames } },
    select: { id: true, name: true, city: true },
  });
  const shops: { id: string; name: string; area: string; isNew: boolean }[] = linked.map((s) => ({ id: s.id, name: s.name, area: s.city!, isNew: false }));
  const used = new Set(shops.map((s) => s.name.toLowerCase()));
  const totalWeight = AREAS.reduce((n, [, w]) => n + w, 0);
  for (let i = 0; shops.length < 96 && i < 600; i++) {
    const name = `${FIRST[Math.floor(rnd("first", i) * FIRST.length)]} ${SECOND[Math.floor(rnd("second", i) * SECOND.length)]}`;
    if (used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    const area = weighted(AREAS.map(([a, w]) => [a, w / totalWeight] as [string, number]), rnd("area", name));
    shops.push({ id: randomUUID(), name, area, isNew: true });
  }
  await prisma.shop.createMany({ data: shops.filter((s) => s.isNew).map((s) => ({ id: s.id, name: s.name, city: s.area })) });

  const responses: Prisma.SurveyResponseCreateManyInput[] = [];
  const operators: { responseId: string; operator: string; branding: string; simAvailable: boolean; mrs: string | null; coverage: string | null }[] = [];

  for (const [w, wave] of waves.entries()) {
    const current = w === waves.length - 1;
    const row = await prisma.surveyWave.create({
      data: { name: wave.name, shortName: shortWaveName(wave.name), startsOn: wave.startsOn, endsOn: wave.endsOn, status: current ? "OPEN" : "CLOSED" },
    });
    // Closed waves covered most shops; the open one is part way through.
    const coverage = current ? 0.42 : [0.78, 0.84, 0.8, 0.86][w];
    // Visits fall in the wave's last stretch, and never in the future.
    const end = Math.min(wave.endsOn.getTime(), now.getTime() - 60 * 60 * 1000);
    const span = current ? 9 : 16;

    for (const shop of shops) {
      if (rnd("visit", shop.name, w) > coverage) continue;
      const id = randomUUID();
      const by = reps[hash(`${shop.area}|${w}`) % reps.length];
      const dayOffset = Math.floor(rnd("day", shop.area, w) * span) + Math.floor(rnd("jitter", shop.name, w) * 2);
      const minutes = 9 * 60 + Math.floor(rnd("time", shop.name, w) * 8 * 60);
      // Midnight in Bahrain on the chosen day, plus a time in working hours.
      const dayStart = Math.floor((end + 3 * 60 * 60 * 1000) / 86_400_000) * 86_400_000 - 3 * 60 * 60 * 1000 - dayOffset * 86_400_000;
      const visitedAt = new Date(Math.min(now.getTime() - 30 * 60 * 1000, Math.max(wave.startsOn.getTime(), dayStart + minutes * 60_000)));

      const sims = OPS.filter((op) => rnd("sim", shop.name, op) < W.sim[op][w]);
      if (sims.length === 0) sims.push("stc");
      for (const op of OPS) {
        const branded = rnd("brand", shop.name, op) < W.branded[op][w];
        const sim = sims.includes(op);
        const [g, f] = W.mrs[op][w];
        const u = rnd("mrs", shop.name, op, w);
        operators.push({
          responseId: id,
          operator: op,
          branding: branded ? (rnd("full", shop.name, op) < W.full[op][w] ? "FULL" : "GENERIC") : "NONE",
          simAvailable: sim,
          mrs: sim ? (u < g ? "GOOD" : u < g + f ? "FAIR" : "BAD") : null,
          coverage:
            !sim && rnd("na", shop.name, op) < 0.85
              ? NOT_AVAILABLE
              : weighted([["GOOD", W.coverage[op][0]], ["FAIR", W.coverage[op][1]], ["BAD", W.coverage[op][2]]], rnd("cov", shop.name, op, w)),
        });
      }

      const mostSold = weighted(sims.map((op) => [op, W.sold[op][w]] as [Op, number]), rnd("sold", shop.name, w));
      const signBoard = weighted(Object.entries(W.sign) as [string, number][], rnd("sign", shop.name));
      const zainSold = sims.includes(HOME_BRAND as Op);
      const themeOdds = VOICES.map((v) => [v, v.weight[w]] as [(typeof VOICES)[number], number]);
      const voice = !zainSold && rnd("voice-nz", shop.name, w) < 0.5
        ? "Need a Zain registration device to start selling Zain."
        : rnd("voice", shop.name, w) < 0.2
          ? ((v) => v.lines[Math.floor(rnd("line", shop.name, w) * v.lines.length)])(weighted(themeOdds, rnd("theme", shop.name, w)))
          : null;
      const wants = rnd("wants", shop.name, w);

      responses.push({
        id,
        waveId: row.id,
        shopId: shop.id,
        area: shop.area,
        visitedAt,
        submittedById: users[by],
        signBoard,
        mostSold,
        mostSoldReason: weighted(REASONS[mostSold](w), rnd("reason", shop.name, w)),
        wantsHomeSign: signBoard === HOME_BRAND ? "NOT_ASKED" : wants < 0.07 ? "YES" : wants < 0.75 ? "NO" : "NOT_ASKED",
        declineCause: rnd("decline", shop.name, w) < 0.1 ? DECLINE[Math.floor(rnd("decline-pick", shop.name, w) * DECLINE.length)] : null,
        helpSellMore: zainSold && mostSold !== HOME_BRAND ? weighted(HELP(w), rnd("help", shop.name, w)) : null,
        voice,
        source: "APP",
      });
    }
  }

  for (let i = 0; i < responses.length; i += 400) await prisma.surveyResponse.createMany({ data: responses.slice(i, i + 400) });
  for (let i = 0; i < operators.length; i += 1000) await prisma.surveyOperator.createMany({ data: operators.slice(i, i + 1000) });
}

/** Demo only: writes the last closed wave's commentary, as an admin would, so the report shows one. */
export async function seedCommentary() {
  const wave = await prisma.surveyWave.findFirst({ where: { status: "CLOSED", responses: { some: {} } }, orderBy: { startsOn: "desc" } });
  if (!wave || wave.commentary) return;
  const inputs = await commentaryInputs(wave.id, HOME_BRAND);
  if (!inputs || inputs.shops === 0) return;
  await prisma.surveyWave.update({
    where: { id: wave.id },
    data: { commentary: inputs.rules, commentaryAt: wave.endsOn ?? wave.startsOn, commentaryBy: DEMO_USERS.noor.name },
  });
}
