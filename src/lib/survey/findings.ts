import { change, operatorKpis, pct, shareOf, total, type WaveStats } from "./analysis";
import { MOST_SOLD_REASONS, NOT_AVAILABLE, OTHER, SURVEY_OPERATORS } from "./questions";
import { themeLabel } from "./themes";

const pts = (n: number) => `${n} pt${n === 1 ? "" : "s"}`;
const moved = (d: number | null) => (d === null ? "" : d === 0 ? " (no change)" : ` (${d > 0 ? "up" : "down"} ${pts(Math.abs(d))} on the previous wave)`);

const reasonName = (code: string) => (code === OTHER ? "other reasons" : (MOST_SOLD_REASONS.find((r) => r.code === code)?.label.toLowerCase() ?? code));

/**
 * The headline findings of a wave in plain sentences, like the subtitles of
 * the wave report deck. Only facts from the numbers; no guesses at causes.
 */
export function keyFindings(cur: WaveStats, prev: WaveStats | null, home: string): string[] {
  const out: string[] = [];
  if (cur.shops === 0) return out;
  const k = operatorKpis(cur, home);
  const pk = prev ? operatorKpis(prev, home) : null;

  const sold = SURVEY_OPERATORS.map((op) => ({ op, share: shareOf(cur.mostSold, op) ?? 0 })).sort((a, b) => b.share - a.share);
  const leader = sold[0];
  if (leader && leader.share > 0) {
    const reasons = Object.entries(cur.reasons[leader.op] ?? {}).sort((a, b) => b[1] - a[1]);
    const why = reasons[0] ? `, mostly for ${reasonName(reasons[0][0])} (${Math.round((reasons[0][1] / total(cur.reasons[leader.op])) * 100)}%)` : "";
    out.push(
      leader.op === home
        ? `${home} is the most sold connection in ${leader.share}% of shops${moved(change(k.mostSold, pk?.mostSold ?? null))}${why}.`
        : `${leader.op} is the most sold connection in ${leader.share}% of shops${why}. ${home} sells most in ${k.mostSold ?? 0}%${moved(change(k.mostSold, pk?.mostSold ?? null))}.`,
    );
  }

  if (k.sim !== null) {
    const others = SURVEY_OPERATORS.filter((op) => op !== home).map((op) => `${op} ${operatorKpis(cur, op).sim ?? 0}%`);
    out.push(`${home} SIMs are sold in ${k.sim}% of shops${moved(change(k.sim, pk?.sim ?? null))}, against ${others.join(" and ")}.`);
  }

  if (k.mrsGood !== null) {
    const best = SURVEY_OPERATORS.map((op) => ({ op, good: operatorKpis(cur, op).mrsGood ?? -1 })).sort((a, b) => b.good - a.good)[0];
    out.push(
      `${k.mrsGood}% of resellers rate the ${home} registration device good${moved(change(k.mrsGood, pk?.mrsGood ?? null))}` +
        (best && best.op !== home && best.good > k.mrsGood ? `; ${best.op} leads with ${best.good}%.` : "."),
    );
  }

  if (prev) {
    const swings = SURVEY_OPERATORS.map((op) => ({ op, d: change(operatorKpis(cur, op).branded, operatorKpis(prev, op).branded) ?? 0 }))
      .filter((s) => Math.abs(s.d) >= 3)
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    if (swings[0]) {
      const s = swings[0];
      out.push(`${s.op} branding is in ${operatorKpis(cur, s.op).branded}% of shops, ${s.d > 0 ? "up" : "down"} ${pts(Math.abs(s.d))} on the previous wave.`);
    }
  }

  const coverage = cur.coverage[home] ?? {};
  const rated = total(coverage) - (coverage[NOT_AVAILABLE] ?? 0);
  if (rated > 0) {
    const bad = shareOf(coverage, "BAD", [NOT_AVAILABLE]) ?? 0;
    out.push(`${home} coverage is rated good by ${k.coverageGood ?? 0}% of resellers${bad > 0 ? ` and bad by ${bad}%` : ""}.`);
  }

  const themes = Object.entries(cur.themes).sort((a, b) => b[1] - a[1]);
  if (themes[0]) {
    const [key, n] = themes[0];
    const share = pct(n, cur.shops) ?? 0;
    const before = prev ? (pct(prev.themes[key] ?? 0, prev.shops) ?? 0) : null;
    out.push(
      `The most raised topic is ${themeLabel(key).toLowerCase()}, by ${n} shop${n === 1 ? "" : "s"} (${share}%)` +
        (before === null ? "." : before === 0 ? ", new this wave." : `, against ${before}% of shops last wave.`),
    );
  }
  return out;
}
