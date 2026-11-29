import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { areaBreakdown, kpiTable, waveStats } from "@/lib/survey/analysis";
import { csvCell } from "@/lib/survey/csv";
import { getSurveyRows, getWaves } from "@/lib/survey/data";
import { HELP_SELL_MORE, MOST_SOLD_REASONS, OTHER, SURVEY_OPERATORS } from "@/lib/survey/questions";
import { VOICE_THEMES } from "@/lib/survey/themes";

/**
 * The figures behind every chart of the survey report, one column per wave
 * (the selected wave and up to five before it), then the area table of the
 * selected wave. Made for pasting into the wave deck's charts.
 */
export async function GET(req: NextRequest) {
  const auth = await apiUser();
  if (auth.error) return auth.error;
  const sp = req.nextUrl.searchParams;
  const waves = await getWaves();
  const selected = waves.find((w) => w.id === sp.get("wave")) ?? waves.filter((w) => w.responses > 0).pop();
  if (!selected) return Response.json({ error: "There are no survey answers yet." }, { status: 404 });
  const pos = waves.findIndex((w) => w.id === selected.id);
  const series = waves.slice(0, pos + 1).filter((w) => w.responses > 0 || w.id === selected.id).slice(-6);
  const area = sp.get("area")?.trim() || "";

  const rows = await getSurveyRows({ waveId: { in: series.map((w) => w.id) }, ...(area ? { area: { equals: area, mode: "insensitive" as const } } : {}) });
  const stats = series.map((w) => waveStats(rows.filter((r) => r.waveId === w.id)));
  const table = kpiTable(stats, {
    home: HOME_BRAND,
    reasons: [...MOST_SOLD_REASONS, { code: OTHER, label: "Other" }],
    help: [...HELP_SELL_MORE, { code: OTHER, label: "Other" }],
    themes: VOICE_THEMES,
  });

  const fmt = (v: number | null) => (v === null ? "" : v);
  const lines: string[] = [];
  const line = (cells: unknown[]) => lines.push(cells.map(csvCell).join(","));
  line([`Reseller survey KPIs${area ? `, ${area}` : ""}`, `Percentages of shops unless the metric says otherwise. Exported ${new Date().toISOString().slice(0, 10)}.`]);
  line(["Section", "Metric", "Operator", ...series.map((w) => w.shortName)]);
  for (const r of table) line([r.section, r.metric, r.operator, ...r.values.map(fmt)]);

  const current = rows.filter((r) => r.waveId === selected.id);
  if (!area && current.length > 0) {
    lines.push("");
    line([`${selected.name} by area (${HOME_BRAND} figures, and each operator's most sold share)`]);
    line(["Area", "Shops", `${HOME_BRAND} SIMs %`, `${HOME_BRAND} branded %`, `${HOME_BRAND} full branding %`, ...SURVEY_OPERATORS.map((op) => `${op} most sold %`), `${HOME_BRAND} device good %`, `${HOME_BRAND} coverage good %`]);
    for (const a of areaBreakdown(current, HOME_BRAND)) {
      line([a.area, a.shops, fmt(a.sim), fmt(a.branded), fmt(a.full), ...SURVEY_OPERATORS.map((op) => fmt(a.mostSold[op])), fmt(a.mrsGood), fmt(a.coverageGood)]);
    }
  }

  const slug = selected.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return new Response(String.fromCharCode(0xfeff) + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="survey-kpis-${slug}${area ? `-${area.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
