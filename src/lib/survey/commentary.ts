import { prisma } from "../db";
import { followUps, operatorKpis, pct, shareOf, total, waveChanges, waveStats, type WaveChanges, type WaveStats } from "./analysis";
import { getSurveyRows } from "./data";
import { keyFindings } from "./findings";
import { HELP_SELL_MORE, MOST_SOLD_REASONS, NOT_AVAILABLE, OTHER, SURVEY_OPERATORS } from "./questions";
import { VOICE_THEMES } from "./themes";

// The wave report's "Observations and priority actions": stored per wave,
// drafted by AI from a written brief of the wave (or, without AI, from the
// numbers by fixed rules), then edited by an admin.

export type Commentary = { observations: string[]; actions: string[] };

export function readCommentary(value: unknown): Commentary | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.trim() !== "") : []);
  const c = { observations: list(v.observations), actions: list(v.actions) };
  return c.observations.length || c.actions.length ? c : null;
}

const pctText = (v: number | null) => (v === null ? "n/a" : `${v}%`);
const withBefore = (now: number | null, before: number | null | undefined) => (before === undefined ? pctText(now) : `${pctText(now)} (was ${pctText(before)})`);

function reasonLabel(code: string) {
  return code === OTHER ? "other reasons" : (MOST_SOLD_REASONS.find((r) => r.code === code)?.label.toLowerCase() ?? code);
}

function shares(t: Record<string, number>, label: (k: string) => string) {
  const n = total(t);
  return Object.entries(t)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${label(k)} ${Math.round((v / n) * 100)}%`)
    .join(", ");
}

/** A plain-text brief of one wave against the previous one, for the AI. */
function writeBrief(p: {
  wave: { name: string; status: string };
  previous: { name: string } | null;
  cur: WaveStats;
  prev: WaveStats | null;
  changes: WaveChanges | null;
  follow: ReturnType<typeof followUps>;
  comments: { area: string; text: string }[];
  home: string;
}): string {
  const { cur, prev, home } = p;
  const lines: string[] = [];
  lines.push(`Wave: ${p.wave.name}, ${cur.shops} shops surveyed${p.wave.status === "OPEN" ? " so far (the wave is still open)" : ""}.`);
  lines.push(p.previous && prev ? `Previous wave: ${p.previous.name}, ${prev.shops} shops. Figures in brackets are the previous wave.` : "There is no previous wave to compare with.");
  lines.push("", "Per operator, as a share of shops (device and coverage ratings as a share of shops that rated them):");
  for (const op of SURVEY_OPERATORS) {
    const k = operatorKpis(cur, op);
    const b = prev ? operatorKpis(prev, op) : undefined;
    lines.push(
      `- ${op}: SIMs sold ${withBefore(k.sim, b?.sim)}; any branding ${withBefore(k.branded, b?.branded)}; full branding ${withBefore(pct(cur.branding[op]?.FULL ?? 0, cur.shops), prev ? pct(prev.branding[op]?.FULL ?? 0, prev.shops) : undefined)}; most sold ${withBefore(k.mostSold, b?.mostSold)}; device rated good ${withBefore(k.mrsGood, b?.mrsGood)}, bad ${pctText(shareOf(cur.mrs[op] ?? {}, "BAD"))}; coverage rated good ${withBefore(k.coverageGood, b?.coverageGood)}, bad ${pctText(shareOf(cur.coverage[op] ?? {}, "BAD", [NOT_AVAILABLE]))}; sign boards ${k.signBoards}.`,
    );
  }
  lines.push("", "Why the most sold connection sells most, this wave:");
  for (const op of SURVEY_OPERATORS) if (total(cur.reasons[op] ?? {})) lines.push(`- ${op} (${total(cur.reasons[op])} shops): ${shares(cur.reasons[op], reasonLabel)}.`);
  if (total(cur.help)) {
    lines.push("", `What would help sell ${home} more (asked where ${home} is sold but not most sold): ${shares(cur.help, (k) => (k === OTHER ? "other" : (HELP_SELL_MORE.find((h) => h.code === k)?.label.toLowerCase() ?? k)))}.`);
  }
  lines.push(`Would like a ${home} sign board: yes ${pctText(shareOf(cur.wantsSign, "YES"))}, no ${pctText(shareOf(cur.wantsSign, "NO"))}, not asked ${pctText(shareOf(cur.wantsSign, "NOT_ASKED"))}.`);
  if (p.changes && p.changes.compared > 0) {
    const c = p.changes;
    lines.push(
      "",
      `Shop by shop changes for ${home} since the previous wave (${c.compared} shops surveyed in both): started selling ${home} SIMs ${c.simGained.length}, stopped ${c.simLost.length}; ${home} became most sold ${c.soldWon.length}, stopped being most sold ${c.soldLost.length}; branding improved ${c.brandingUp.length}, reduced ${c.brandingDown.length}; device rating better ${c.deviceBetter.length}, worse ${c.deviceWorse.length}.`,
    );
  }
  lines.push(
    "",
    `Shops to follow up: ${p.follow.noSims.length} sell no ${home} SIMs; ${p.follow.devices.length} asked for a registration device or rated ${home}'s bad; ${p.follow.wantSign.length} want a ${home} sign board and have none.`,
  );
  const topics = VOICE_THEMES.filter((t) => (cur.themes[t.key] ?? 0) > 0 || (prev?.themes[t.key] ?? 0) > 0).map(
    (t) => `${t.label.toLowerCase()} ${pct(cur.themes[t.key] ?? 0, cur.shops)}%${prev ? ` (was ${pct(prev.themes[t.key] ?? 0, prev.shops)}%)` : ""}`,
  );
  if (topics.length) lines.push(`Topics in resellers' comments, as a share of shops: ${topics.join("; ")}.`);
  if (p.comments.length) {
    lines.push("", "Resellers' comments this wave (area, then their words):");
    for (const c of p.comments.slice(0, 80)) lines.push(`- ${c.area}: "${c.text.replace(/\s+/g, " ").slice(0, 300)}"`);
  }
  return lines.join("\n");
}

const shopsN = (n: number) => `${n} shop${n === 1 ? "" : "s"}`;

/** A draft from the numbers alone, used when AI is off (and in demo mode). */
function ruleDraft(p: { cur: WaveStats; prev: WaveStats | null; changes: WaveChanges | null; follow: ReturnType<typeof followUps>; home: string }): Commentary {
  const { cur, prev, home, follow } = p;
  const observations = keyFindings(cur, prev, home).slice(0, 4);
  if (p.changes && (p.changes.soldWon.length || p.changes.soldLost.length)) {
    observations.push(
      `Of the ${shopsN(p.changes.compared)} surveyed in both waves, ${p.changes.soldLost.length} stopped selling ${home} most and ${p.changes.soldWon.length} started.`,
    );
  }
  const n = (key: string) => cur.themes[key] ?? 0;
  const k = operatorKpis(cur, home);
  const ideas: { weight: number; text: string }[] = [];
  if (follow.devices.length || (k.mrsGood !== null && k.mrsGood < 70)) {
    ideas.push({ weight: follow.devices.length + 5, text: `Replace or upgrade the ${home} registration devices, starting with the ${shopsN(follow.devices.length)} that asked for one or rated theirs bad.` });
  }
  if (follow.noSims.length) ideas.push({ weight: follow.noSims.length + 4, text: `Visit the ${shopsN(follow.noSims.length)} that sell no ${home} SIMs, with a registration device to get them started.` });
  if (n("commission")) ideas.push({ weight: n("commission") + 2, text: `Review ${home} commission against rivals; ${shopsN(n("commission"))} raised it this wave.` });
  const topHelp = Object.entries(cur.help).sort((a, b) => b[1] - a[1])[0];
  if (n("offers") || topHelp?.[0] === "EXCLUSIVE_PACKAGES") {
    ideas.push({ weight: n("offers") + (topHelp?.[0] === "EXCLUSIVE_PACKAGES" ? 3 : 0), text: `Give resellers exclusive ${home} offers to sell, the top answer to what would help sell ${home} more.` });
  }
  if (n("network") || (shareOf(cur.coverage[home] ?? {}, "BAD", [NOT_AVAILABLE]) ?? 0) >= 10) {
    ideas.push({ weight: n("network") + 1, text: `Pass the coverage complaints to the network team with the areas they come from.` });
  }
  if (follow.wantSign.length) ideas.push({ weight: follow.wantSign.length, text: `Install ${home} sign boards at the ${shopsN(follow.wantSign.length)} that asked for one.` });
  if (n("support")) ideas.push({ weight: n("support"), text: `Plan regular visits: ${shopsN(n("support"))} ${n("support") === 1 ? "says" : "say"} nobody from ${home} comes to see them.` });
  if (n("targets")) ideas.push({ weight: n("targets"), text: `Review how monthly sales targets are set; ${shopsN(n("targets"))} ${n("targets") === 1 ? "says" : "say"} they keep rising.` });
  if (n("kiosk")) ideas.push({ weight: n("kiosk"), text: `Look at where outdoor kiosks sit near resellers; ${shopsN(n("kiosk"))} ${n("kiosk") === 1 ? "says" : "say"} kiosks take their customers.` });
  const actions = ideas.sort((a, b) => b.weight - a.weight).slice(0, 5).map((i) => i.text);
  return { observations, actions };
}

/** Everything needed to draft a wave's commentary: the AI brief and the rule-based draft. */
export async function commentaryInputs(waveId: string, home: string) {
  const wave = await prisma.surveyWave.findUnique({ where: { id: waveId } });
  if (!wave) return null;
  const previous = await prisma.surveyWave.findFirst({ where: { startsOn: { lt: wave.startsOn }, responses: { some: {} } }, orderBy: { startsOn: "desc" } });
  const rows = await getSurveyRows({ waveId: { in: [wave.id, ...(previous ? [previous.id] : [])] } });
  const curRows = rows.filter((r) => r.waveId === wave.id);
  const prevRows = previous ? rows.filter((r) => r.waveId === previous.id) : [];
  const cur = waveStats(curRows);
  const prev = previous ? waveStats(prevRows) : null;
  const changes = previous ? waveChanges(curRows, prevRows, home) : null;
  const follow = followUps(curRows, home);
  const comments = curRows.flatMap((r) => [r.voice, r.declineCause].filter((t): t is string => Boolean(t)).map((text) => ({ area: r.area, text })));
  return {
    shops: cur.shops,
    brief: writeBrief({ wave, previous, cur, prev, changes, follow, comments, home }),
    rules: ruleDraft({ cur, prev, changes, follow, home }),
  };
}

