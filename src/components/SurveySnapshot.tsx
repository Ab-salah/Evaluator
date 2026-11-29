import Link from "next/link";
import { HOME_BRAND } from "@/lib/action-plan";
import { change, operatorKpis, waveStats } from "@/lib/survey/analysis";
import { getSurveyRows, getWaves, wavePeriod } from "@/lib/survey/data";
import { keyFindings } from "@/lib/survey/findings";
import { Delta } from "./SurveyCharts";
import { btn, Card, Icon } from "./ui";

/** The latest survey wave at a glance, for the dashboard. Renders nothing before the first answers. */
export async function SurveySnapshot() {
  const waves = await getWaves();
  const withData = waves.filter((w) => w.responses > 0);
  const wave = withData[withData.length - 1];
  if (!wave) return null;
  const previous = withData[withData.length - 2] ?? null;
  const rows = await getSurveyRows({ waveId: { in: [wave.id, ...(previous ? [previous.id] : [])] } });
  const cur = waveStats(rows.filter((r) => r.waveId === wave.id));
  const prev = previous ? waveStats(rows.filter((r) => r.waveId === previous.id)) : null;
  const k = operatorKpis(cur, HOME_BRAND);
  const pk = prev ? operatorKpis(prev, HOME_BRAND) : null;
  const finding = keyFindings(cur, prev, HOME_BRAND)[0];

  const stats = [
    // An open wave is still filling up, so its shop count isn't compared yet.
    { label: wave.status === "OPEN" ? "Shops so far" : "Shops covered", value: String(cur.shops), delta: prev && wave.status !== "OPEN" ? cur.shops - prev.shops : null, unit: "" },
    { label: `${HOME_BRAND} most sold`, value: `${k.mostSold ?? 0}%`, delta: change(k.mostSold, pk?.mostSold ?? null), unit: " pts" },
    { label: `${HOME_BRAND} SIMs`, value: `${k.sim ?? 0}%`, delta: change(k.sim, pk?.sim ?? null), unit: " pts" },
    { label: "Device rated good", value: k.mrsGood === null ? "n/a" : `${k.mrsGood}%`, delta: change(k.mrsGood, pk?.mrsGood ?? null), unit: " pts" },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-bold text-brand-950">
            <Icon name="clipboard" className="h-4 w-4 text-brand-700" /> Reseller survey · {wave.name}
            {wave.status === "OPEN" && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Open</span>}
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            {wavePeriod(wave)}
            {previous ? ` · against ${previous.name}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/surveys/new" className={btn.ghost}>
            <Icon name="plus" className="h-4 w-4" /> Survey
          </Link>
          <Link href="/surveys" className={btn.secondary}>
            <Icon name="chart" className="h-4 w-4" /> Open report
          </Link>
        </div>
      </div>
      <div className="grid grid-cols-2 divide-neutral-100 sm:grid-cols-4 sm:divide-x">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-3 sm:px-5">
            <div className="text-[11px] font-bold text-neutral-500">{s.label}</div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-extrabold tabular-nums text-brand-950">{s.value}</span>
              <Delta value={s.delta} unit={s.unit} />
            </div>
          </div>
        ))}
      </div>
      {finding && <p className="border-t border-neutral-100 bg-canvas/60 px-4 py-2.5 text-xs text-brand-900 sm:px-5">{finding}</p>}
    </Card>
  );
}
