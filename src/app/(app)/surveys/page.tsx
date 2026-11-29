import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { brandColors } from "@/lib/brand-colors";
import { getSurveyRows, getWaves, wavePeriod } from "@/lib/survey/data";
import { areaBreakdown, change, followUps, operatorKpis, pct, total, waveChanges, waveStats, type ShopChange, type WaveStats } from "@/lib/survey/analysis";
import { readCommentary } from "@/lib/survey/commentary";
import { waveProgress } from "@/lib/survey/progress";
import { aiEnabled } from "@/lib/ai-vision";
import { DEMO_MODE } from "@/lib/demo/mode";
import { keyFindings } from "@/lib/survey/findings";
import {
  BRANDING,
  BRANDING_COLORS,
  HELP_COLORS,
  HELP_SELL_MORE,
  MOST_SOLD_REASONS,
  NON_TELECOM,
  NOT_AVAILABLE,
  OTHER,
  RATING_COLORS,
  RATINGS,
  REASON_COLORS,
  SURVEY_OPERATORS,
  WANTS_COLORS,
  WANTS_SIGN,
} from "@/lib/survey/questions";
import { themeLabel, themesOf, themeTrend, VOICE_THEMES } from "@/lib/survey/themes";
import { BarList, Delta, StackedBars, StatTile, TrendTag, type Segment } from "@/components/SurveyCharts";
import { TrendChart } from "@/components/TrendChart";
import { btn, Card, CardHeader, EmptyState, Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "./PrintButton";
import { CommentaryCard } from "./CommentaryCard";

export const metadata: Metadata = { title: "Reseller survey" };
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: process.env.TZ || "Asia/Bahrain" });
const ratingSegments: Segment[] = RATINGS.map((r) => ({ key: r.code, label: r.label, color: RATING_COLORS[r.code] }));

export default async function SurveyReport({ searchParams }: { searchParams: Promise<{ wave?: string; area?: string }> }) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const [sp, waves] = await Promise.all([searchParams, getWaves()]);
  const home = HOME_BRAND;
  const colors = brandColors([...SURVEY_OPERATORS]);

  const newSurvey = (
    <Link href="/surveys/new" className={btn.primary}>
      <Icon name="clipboard" className="h-4 w-4" /> New survey
    </Link>
  );

  if (waves.length === 0) {
    return (
      <div>
        <PageHeader title="Reseller survey" subtitle="Answers per shop, per area and per wave, with the wave report built from them." />
        <Card>
          <EmptyState
            icon="clipboard"
            title="No survey waves yet"
            action={
              isAdmin ? (
                <Link href="/surveys/waves" className={btn.primary}>
                  <Icon name="plus" className="h-4 w-4" /> Set up the first wave
                </Link>
              ) : undefined
            }
          >
            {isAdmin
              ? "A wave is one round of reseller visits, for example Wave 3 2026. Create one, then field users can start answering, or import an earlier wave from its Google Form CSV."
              : "An admin needs to open a survey wave before answers can be entered."}
          </EmptyState>
        </Card>
      </div>
    );
  }

  const withData = waves.filter((w) => w.responses > 0);
  const selected = waves.find((w) => w.id === sp.wave) ?? withData[withData.length - 1] ?? waves[waves.length - 1];
  const pos = waves.findIndex((w) => w.id === selected.id);
  const previous = [...waves.slice(0, pos)].reverse().find((w) => w.responses > 0) ?? null;
  const series = waves.slice(0, pos + 1).filter((w) => w.responses > 0 || w.id === selected.id).slice(-6);
  const recent = series.slice(-3);

  const areaCounts = await prisma.surveyResponse.groupBy({
    by: ["waveId", "area"],
    where: { waveId: { in: [selected.id, ...(previous ? [previous.id] : [])] } },
    _count: { _all: true },
  });
  const areasHere = areaCounts.filter((a) => a.waveId === selected.id).sort((a, b) => b._count._all - a._count._all);
  const area = areasHere.find((a) => a.area.toLowerCase() === (sp.area ?? "").trim().toLowerCase())?.area ?? "";

  const rows = await getSurveyRows({ waveId: { in: series.map((w) => w.id) }, ...(area ? { area } : {}) });
  const rowsOf = (id: string) => rows.filter((r) => r.waveId === id);
  const stats = new Map<string, WaveStats>(series.map((w) => [w.id, waveStats(rowsOf(w.id))]));
  const cur = stats.get(selected.id)!;
  const prev = previous ? (stats.get(previous.id) ?? null) : null;
  const k = operatorKpis(cur, home);
  const pk = prev ? operatorKpis(prev, home) : null;
  const current = rowsOf(selected.id);
  const changes = previous ? waveChanges(current, rowsOf(previous.id), home) : null;
  const [progress, saved, aiOn] = await Promise.all([
    selected.status === "OPEN" ? waveProgress(selected.id) : Promise.resolve(null),
    prisma.surveyWave.findUnique({ where: { id: selected.id }, select: { commentary: true, commentaryAt: true, commentaryBy: true } }),
    aiEnabled(),
  ]);
  const commentary = readCommentary(saved?.commentary);

  const href = (patch: { wave?: string; area?: string }) => {
    const p = new URLSearchParams();
    const merged = { wave: selected.id, area: area || undefined, ...patch };
    for (const [key, v] of Object.entries(merged)) if (v) p.set(key, v);
    return `/surveys?${p}`;
  };
  const exportHref = `/api/surveys/export?${new URLSearchParams({ wave: selected.id, ...(area ? { area } : {}) })}`;
  const kpiHref = `/api/surveys/kpis?${new URLSearchParams({ wave: selected.id, ...(area ? { area } : {}) })}`;

  // A percentage per operator per wave, as a trend line (or bars for a single wave).
  function operatorTrend(metric: (s: WaveStats, op: string) => number | null, what: string) {
    const lines = SURVEY_OPERATORS.map((op) => ({ name: op, color: colors[op], values: series.map((w) => metric(stats.get(w.id)!, op)) }));
    const all = lines.flatMap((l) => l.values.filter((v): v is number => v !== null));
    if (series.length < 2) {
      return (
        <BarList
          caption={what}
          max={100}
          unit="%"
          items={lines.map((l) => ({ key: l.name, label: l.name, value: l.values[0] ?? 0, color: l.color }))}
        />
      );
    }
    const lo = all.length ? Math.max(0, Math.floor((Math.min(...all) - 5) / 10) * 10) : 0;
    return (
      <TrendChart
        labels={series.map((w) => w.shortName)}
        series={lines}
        domain={[Math.min(lo, 90), 100]}
        suffix="%"
        unit="%"
        caption={`${what} by wave. ${selected.shortName}: ${lines.map((l) => `${l.name} ${l.values[l.values.length - 1] ?? "n/a"}%`).join(", ")}.`}
      />
    );
  }

  const opGroups = (waveList: typeof series, pick: (s: WaveStats, op: string) => Record<string, number>) =>
    SURVEY_OPERATORS.map((op) => ({
      title: (
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: colors[op] }} />
          {op}
        </span>
      ),
      rows: waveList.map((w) => ({ label: w.shortName, counts: pick(stats.get(w.id)!, op) })),
    }));

  const findings = keyFindings(cur, prev, home);
  if (changes && (changes.soldLost.length || changes.soldWon.length)) {
    findings.push(
      `Of the ${changes.compared} shops surveyed in both waves, ${changes.soldLost.length} stopped selling ${home} most and ${changes.soldWon.length} started.`,
    );
  }
  const follow = followUps(current, home);
  const areaLines = areaBreakdown(current, home);
  // Share of the wave's shops raising each topic, so a wave in progress compares fairly.
  const themeRows = VOICE_THEMES.map((t) => {
    const n = cur.themes[t.key] ?? 0;
    const before = prev ? (prev.themes[t.key] ?? 0) : null;
    return { ...t, n, share: pct(n, cur.shops) ?? 0, beforeShare: prev && before !== null ? (pct(before, prev.shops) ?? 0) : null };
  })
    .filter((t) => t.n > 0 || (t.beforeShare ?? 0) > 0)
    .sort((a, b) => b.n - a.n);
  const comments = current
    .filter((r) => r.voice || r.declineCause)
    .sort((a, b) => b.visitedAt.getTime() - a.visitedAt.getTime());
  const reasonKeys = [...MOST_SOLD_REASONS.map((r) => r.code), OTHER].filter((code) => recent.some((w) => SURVEY_OPERATORS.some((op) => (stats.get(w.id)!.reasons[op]?.[code] ?? 0) > 0)));
  const helpItems = [...HELP_SELL_MORE.map((h) => ({ code: h.code, label: h.label })), { code: OTHER, label: "Other" }]
    .map((h) => ({ ...h, n: cur.help[h.code] ?? 0, before: prev ? (prev.help[h.code] ?? 0) : null }))
    .filter((h) => h.n > 0 || (h.before ?? 0) > 0)
    .sort((a, b) => b.n - a.n);
  const helpTotal = total(cur.help);
  const helpBeforeTotal = prev ? total(prev.help) : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reseller survey"
        subtitle={
          <>
            {selected.name} · {wavePeriod(selected)} · {cur.shops} shop{cur.shops === 1 ? "" : "s"}
            {area ? ` in ${area}` : ` in ${areasHere.length} area${areasHere.length === 1 ? "" : "s"}`}
            {previous ? ` · compared with ${previous.name}` : ""}
          </>
        }
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton />
            {cur.shops > 0 && (
              <>
                <a href={kpiHref} className={btn.secondary} download title="Every figure in this report, wave by wave, as a spreadsheet for the deck">
                  <Icon name="chart" className="h-4 w-4" /> KPI table
                </a>
                <a href={exportHref} className={btn.secondary} download title="Every answer in this wave as a spreadsheet, in the Google Form layout">
                  <Icon name="download" className="h-4 w-4" /> Answers
                </a>
              </>
            )}
            {newSurvey}
          </div>
        }
      />

      <div className="space-y-2 print:hidden">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {[...waves].reverse().map((w) => (
            <Link
              key={w.id}
              href={href({ wave: w.id, area: undefined })}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
                w.id === selected.id ? "bg-brand-700 text-white" : "bg-white text-brand-900 ring-1 ring-neutral-200 hover:bg-brand-50"
              }`}
            >
              {w.name}
              {w.status === "OPEN" && <span className={`h-1.5 w-1.5 rounded-full ${w.id === selected.id ? "bg-zain-lime" : "bg-emerald-500"}`} title="Open" />}
              <span className={`rounded-full px-1.5 text-[11px] ${w.id === selected.id ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>{w.responses}</span>
            </Link>
          ))}
        </div>
        {areasHere.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <Link
              href={href({ area: "" })}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${!area ? "bg-zain-teal text-white" : "bg-white text-brand-900 ring-1 ring-neutral-200 hover:bg-brand-50"}`}
            >
              All areas
            </Link>
            {areasHere.map((a) => (
              <Link
                key={a.area}
                href={href({ area: a.area })}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${area === a.area ? "bg-zain-teal text-white" : "bg-white text-brand-900 ring-1 ring-neutral-200 hover:bg-brand-50"}`}
              >
                {a.area} <span className="opacity-60">{a._count._all}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {cur.shops === 0 ? (
        <Card>
          <EmptyState
            icon="clipboard"
            title={`No answers in ${selected.name} yet`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {newSurvey}
                {isAdmin && (
                  <Link href="/surveys/waves#import" className={btn.secondary}>
                    <Icon name="upload" className="h-4 w-4" /> Import a CSV
                  </Link>
                )}
              </div>
            }
          >
            The report fills in as shops are surveyed{selected.status === "OPEN" ? "" : ". This wave is closed; an admin can reopen it"}.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Shops covered"
              value={cur.shops}
              accent="#344c98"
              hint={
                selected.status === "OPEN"
                  ? `so far, wave open${previous ? ` · ${prev?.shops ?? 0} in ${previous.shortName}` : ""}`
                  : previous
                    ? `${prev?.shops ?? 0} in ${previous.shortName}`
                    : `${areasHere.length} areas`
              }
              delta={selected.status === "OPEN" ? undefined : <Delta value={prev ? cur.shops - prev.shops : null} unit="" />}
            />
            <StatTile
              label={`${home} most sold`}
              value={`${k.mostSold ?? 0}%`}
              accent={colors[home]}
              hint="of shops"
              delta={<Delta value={change(k.mostSold, pk?.mostSold ?? null)} />}
            />
            <StatTile
              label={`${home} SIMs available`}
              value={`${k.sim ?? 0}%`}
              accent={colors[home]}
              hint="of shops sell them"
              delta={<Delta value={change(k.sim, pk?.sim ?? null)} />}
            />
            <StatTile
              label={`${home} device rated good`}
              value={k.mrsGood === null ? "n/a" : `${k.mrsGood}%`}
              accent={colors[home]}
              hint="registration device (MRS)"
              delta={<Delta value={change(k.mrsGood, pk?.mrsGood ?? null)} />}
            />
          </div>

          {progress && (
            <Card className="print:hidden">
              <CardHeader
                title="Wave in progress"
                subtitle={
                  progress.previous
                    ? `${progress.revisited} of ${progress.expected} shops from ${progress.previous.shortName} surveyed again, plus ${progress.newShops} new. ${progress.toVisit.length} still to visit.`
                    : `${progress.done} shops surveyed so far.`
                }
                action={
                  <Link href={`/surveys/progress?wave=${selected.id}`} className={btn.ghost}>
                    Open progress
                  </Link>
                }
              />
              {progress.previous && progress.expected > 0 && (
                <div className="space-y-3 p-4 sm:p-5">
                  <div className="h-3 overflow-hidden rounded-full bg-neutral-100">
                    <div className="h-full animate-grow rounded-full bg-zain-teal" style={{ width: `${Math.min(100, (progress.revisited / progress.expected) * 100)}%` }} />
                  </div>
                  <ul className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs sm:grid-cols-4">
                    {progress.areas
                      .filter((a) => a.expected > 0)
                      .map((a) => (
                        <li key={a.area} className="flex justify-between gap-2">
                          <Link href={`/surveys/progress?wave=${selected.id}&area=${encodeURIComponent(a.area)}`} className="truncate font-bold text-brand-900 hover:underline">
                            {a.area}
                          </Link>
                          <span className={`tabular-nums ${a.revisited >= a.expected ? "font-bold text-emerald-700" : "text-neutral-500"}`}>
                            {a.revisited}/{a.expected}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {findings.length > 0 && (
            <Card className="break-inside-avoid">
              <CardHeader title="Key findings" subtitle={`Worked out from the answers${previous ? `, against ${previous.name}` : ""}.`} />
              <ul className="space-y-2 p-4 text-sm text-brand-950 sm:p-5">
                {findings.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zain-teal" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <CommentaryCard
            key={`${selected.id}-${saved?.commentaryAt?.getTime() ?? 0}`}
            waveId={selected.id}
            waveName={selected.name}
            initial={commentary}
            meta={saved?.commentaryBy && saved.commentaryAt ? `${saved.commentaryBy}, ${day(saved.commentaryAt)}` : null}
            canEdit={isAdmin}
            draftLabel={DEMO_MODE || aiOn ? "Draft with AI" : "Suggest from the numbers"}
          />

          {changes && changes.compared > 0 && (
            <Card className="break-inside-avoid">
              <CardHeader
                title={`What changed since ${previous!.shortName}`}
                subtitle={`Shop by shop for ${home}, across the ${changes.compared} shops surveyed in both waves${area ? ` in ${area}` : ""}. Tap a shop to see its history.`}
              />
              <div className="grid divide-y divide-neutral-100 sm:grid-cols-2 [&>*]:min-w-0">
                <ChangePair title={`${home} SIMs`} gained={changes.simGained} lost={changes.simLost} gainedLabel="started selling" lostLabel="stopped selling" />
                <ChangePair title="Most sold connection" gained={changes.soldWon} lost={changes.soldLost} gainedLabel={`now ${home}`} lostLabel={`no longer ${home}`} />
                <ChangePair title={`${home} branding`} gained={changes.brandingUp} lost={changes.brandingDown} gainedLabel="more branding" lostLabel="less branding" />
                <ChangePair title={`${home} device rating`} gained={changes.deviceBetter} lost={changes.deviceWorse} gainedLabel="rated better" lostLabel="rated worse" />
              </div>
            </Card>
          )}

          <SectionTitle n={1} title="Coverage" />
          <Card className="break-inside-avoid">
            <CardHeader
              title="Shops covered per area"
              subtitle={`Each area's share of the wave's shops, with the number of shops${previous ? `. ${selected.shortName} against ${previous.shortName}` : ""}.`}
            />
            <div className="p-4 sm:p-5">
              {(() => {
                const all = new Map<string, { now: number; before: number }>();
                for (const a of areaCounts) {
                  const e = all.get(a.area) ?? { now: 0, before: 0 };
                  if (a.waveId === selected.id) e.now = a._count._all;
                  else e.before = a._count._all;
                  all.set(a.area, e);
                }
                const sum = (wave: string) => areaCounts.filter((a) => a.waveId === wave).reduce((n, a) => n + a._count._all, 0);
                const nowTotal = sum(selected.id);
                const beforeTotal = previous ? sum(previous.id) : 0;
                return (
                  <BarList
                    caption="Shops covered per area"
                    unit="%"
                    compare={previous ? { now: selected.shortName, before: previous.shortName } : undefined}
                    items={[...all.entries()]
                      .sort((a, b) => b[1].now - a[1].now || b[1].before - a[1].before)
                      .map(([name, v]) => ({
                        key: name,
                        label: name,
                        value: pct(v.now, nowTotal) ?? 0,
                        previous: previous ? (pct(v.before, beforeTotal) ?? 0) : undefined,
                        display: `${pct(v.now, nowTotal) ?? 0}% (${v.now})`,
                        href: href({ area: name }),
                        color: area && area !== name ? "#c5cbe0" : "#344c98",
                      }))}
                  />
                );
              })()}
            </div>
          </Card>

          <SectionTitle n={2} title="Availability and branding" />
          <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
            <Card className="break-inside-avoid">
              <CardHeader title="SIM availability" subtitle="Share of shops selling each operator's SIMs." />
              <div className="p-4 sm:p-5">{operatorTrend((s, op) => pct(s.sim[op] ?? 0, s.shops), "SIM availability")}</div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader title="Branding" subtitle="Share of shops with any branding of the operator, full or generic." />
              <div className="p-4 sm:p-5">{operatorTrend((s, op) => pct(s.branded[op] ?? 0, s.shops), "Shops with branding")}</div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader title="Branding type" subtitle="Full shop branding against generic posters and stickers." />
              <div className="p-4 sm:p-5">
                <StackedBars
                  caption="Branding type per operator"
                  segments={BRANDING.map((b) => ({ key: b.code, label: b.label, color: BRANDING_COLORS[b.code] }))}
                  groups={opGroups(previous ? [previous, selected] : [selected], (s, op) => s.branding[op] ?? {})}
                />
              </div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader title="Sign boards" subtitle="Share of shops whose sign board carries each operator, with the number of shops." />
              <div className="p-4 sm:p-5">
                <BarList
                  caption="Sign boards per operator"
                  unit="%"
                  max={100}
                  compare={previous ? { now: selected.shortName, before: previous.shortName } : undefined}
                  items={[...SURVEY_OPERATORS, NON_TELECOM].map((code) => ({
                    key: code,
                    label: code === NON_TELECOM ? "Non-telecom (own sign)" : code,
                    value: pct(cur.signBoards[code] ?? 0, cur.shops) ?? 0,
                    previous: prev ? (pct(prev.signBoards[code] ?? 0, prev.shops) ?? 0) : undefined,
                    display: `${pct(cur.signBoards[code] ?? 0, cur.shops) ?? 0}% (${cur.signBoards[code] ?? 0})`,
                    color: code === NON_TELECOM ? "#8a93b3" : colors[code],
                  }))}
                />
              </div>
            </Card>
          </div>

          <SectionTitle n={3} title="Registration devices" />
          <Card className="break-inside-avoid">
            <CardHeader title="Registration device (MRS) performance" subtitle="How resellers rate each operator's device, for the operators they sell." />
            <div className="p-4 sm:p-5">
              <StackedBars caption="Registration device ratings per operator and wave" segments={ratingSegments} groups={opGroups(recent, (s, op) => s.mrs[op] ?? {})} />
            </div>
          </Card>

          <SectionTitle n={4} title="Sales" />
          <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
            <Card className="break-inside-avoid">
              <CardHeader title="Most sold connection" subtitle="Which operator sells most in each shop." />
              <div className="p-4 sm:p-5">
                <StackedBars
                  caption="Most sold connection by wave"
                  segments={SURVEY_OPERATORS.map((op) => ({ key: op, label: op, color: colors[op] }))}
                  groups={[{ rows: series.slice(-4).map((w) => ({ label: w.shortName, counts: stats.get(w.id)!.mostSold })) }]}
                />
              </div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader title="Why it sells most" subtitle="Reasons given where each operator is the most sold." />
              <div className="p-4 sm:p-5">
                <StackedBars
                  caption="Reasons for being most sold"
                  segments={reasonKeys.map((code) => ({ key: code, label: code === OTHER ? "Other" : MOST_SOLD_REASONS.find((r) => r.code === code)!.label, color: REASON_COLORS[code] }))}
                  groups={opGroups(recent, (s, op) => s.reasons[op] ?? {}).filter((g, i) => recent.some((w) => total(stats.get(w.id)!.reasons[SURVEY_OPERATORS[i]] ?? {}) > 0))}
                />
              </div>
            </Card>
          </div>

          <SectionTitle n={5} title="Network perception" />
          <Card className="break-inside-avoid">
            <CardHeader title="Coverage in the area" subtitle="How resellers rate each operator's coverage. Shops where an operator isn't available are left out." />
            <div className="p-4 sm:p-5">
              <StackedBars caption="Coverage ratings per operator and wave" segments={ratingSegments} groups={opGroups(recent, (s, op) => s.coverage[op] ?? {})} />
              <p className="mt-2 text-[11px] text-neutral-500">
                Not available in {selected.shortName}:{" "}
                {SURVEY_OPERATORS.map((op) => `${op} ${cur.coverage[op]?.[NOT_AVAILABLE] ?? 0}`).join(", ")} shops.
              </p>
            </div>
          </Card>

          <SectionTitle n={6} title={`${home} opportunities`} />
          <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
            <Card className="break-inside-avoid">
              <CardHeader title={`Would like a ${home} sign board`} />
              <div className="p-4 sm:p-5">
                <StackedBars
                  caption={`Interest in a ${home} sign board by wave`}
                  segments={WANTS_SIGN.map((w) => ({ key: w.code, label: w.label, color: WANTS_COLORS[w.code] }))}
                  groups={[{ rows: recent.map((w) => ({ label: w.shortName, counts: stats.get(w.id)!.wantsSign })) }]}
                />
              </div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader title={`What would help sell ${home} more`} subtitle={`Asked where ${home} is sold but isn't the most sold.`} />
              <div className="p-4 sm:p-5">
                {helpItems.length === 0 ? (
                  <p className="text-sm text-neutral-500">No answers in this wave.</p>
                ) : (
                  <BarList
                    caption={`What would help sell ${home} more`}
                    unit="%"
                    compare={previous ? { now: selected.shortName, before: previous.shortName } : undefined}
                    items={helpItems.map((h) => ({
                      key: h.code,
                      label: h.label,
                      value: pct(h.n, helpTotal) ?? 0,
                      previous: previous ? (pct(h.before ?? 0, helpBeforeTotal) ?? 0) : undefined,
                      display: `${pct(h.n, helpTotal) ?? 0}% (${h.n})`,
                      color: HELP_COLORS[h.code],
                    }))}
                  />
                )}
              </div>
            </Card>
          </div>

          <Card className="break-inside-avoid">
            <CardHeader title="Shops to follow up" subtitle={`From ${selected.name}${area ? ` in ${area}` : ""}. Tap a shop to see its history.`} />
            <div className="grid divide-y divide-neutral-100 lg:grid-cols-3 lg:divide-x lg:divide-y-0 [&>*]:min-w-0">
              <FollowList title={`No ${home} SIMs`} hint="Shops selling rivals only" items={follow.noSims} tint="#d64550" />
              <FollowList title="Registration device" hint={`Asked for one, or rated ${home}'s bad`} items={follow.devices} tint="#f0b429" />
              <FollowList title={`Want a ${home} sign board`} hint="Said yes and don't have one" items={follow.wantSign} tint="#2e9e6b" />
            </div>
          </Card>

          <SectionTitle n={7} title="Areas" />
          <Card className="break-inside-avoid">
            <CardHeader title={`${home} by area`} subtitle={`${selected.name}. Percentages are shares of the area's shops; most sold shares are of shops that answered.`} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-100 text-left text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                    <th className="px-4 py-2.5 sm:px-5">Area</th>
                    <th className="px-2 py-2.5 text-right">Shops</th>
                    <th className="px-2 py-2.5 text-right">SIMs</th>
                    <th className="px-2 py-2.5 text-right">Branded</th>
                    <th className="px-2 py-2.5 text-right">Full</th>
                    {SURVEY_OPERATORS.map((op) => (
                      <th key={op} className="px-2 py-2.5 text-right">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ background: colors[op] }} />
                          {op} sold
                        </span>
                      </th>
                    ))}
                    <th className="px-2 py-2.5 text-right">Device good</th>
                    <th className="px-4 py-2.5 text-right sm:px-5">Coverage good</th>
                  </tr>
                </thead>
                <tbody>
                  {areaLines.map((l) => (
                    <tr key={l.area} className="border-b border-neutral-50 last:border-0">
                      <td className="px-4 py-2 font-bold text-brand-950 sm:px-5">
                        <Link href={href({ area: l.area })} className="hover:underline">
                          {l.area}
                        </Link>
                      </td>
                      <td className="px-2 py-2 text-right">{l.shops}</td>
                      <Pct v={l.sim} />
                      <Pct v={l.branded} />
                      <Pct v={l.full} />
                      {SURVEY_OPERATORS.map((op) => (
                        <Pct key={op} v={l.mostSold[op]} strong={op === home} />
                      ))}
                      <Pct v={l.mrsGood} />
                      <Pct v={l.coverageGood} last />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <SectionTitle n={8} title="Voice of reseller" />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] [&>*]:min-w-0">
            <Card className="break-inside-avoid">
              <CardHeader
                title="What resellers raise"
                subtitle={`Shops whose comments touch each topic, as a share of the wave's shops${previous ? `, with the trend since ${previous.shortName}` : ""}.`}
              />
              <div className="p-4 sm:p-5">
                {themeRows.length === 0 ? (
                  <p className="text-sm text-neutral-500">No comments in this wave yet.</p>
                ) : (
                  <BarList
                    caption="Voice of reseller topics"
                    color="#9b4291"
                    unit="%"
                    items={themeRows.map((t) => ({
                      key: t.key,
                      label: t.label,
                      value: t.share,
                      display: `${t.n} (${t.share}%)`,
                      tag: <TrendTag trend={themeTrend(t.share, t.beforeShare)} />,
                      href: `/surveys/responses?${new URLSearchParams({ wave: selected.id, theme: t.key, ...(area ? { area } : {}) })}`,
                    }))}
                  />
                )}
              </div>
            </Card>
            <Card className="break-inside-avoid">
              <CardHeader
                title="In their words"
                subtitle={`${comments.length} shop${comments.length === 1 ? "" : "s"} left a comment.`}
                action={
                  comments.length > 6 ? (
                    <Link href={`/surveys/responses?${new URLSearchParams({ wave: selected.id, voice: "1", ...(area ? { area } : {}) })}`} className={btn.ghost}>
                      See all
                    </Link>
                  ) : undefined
                }
              />
              {comments.length === 0 ? (
                <p className="p-4 text-sm text-neutral-500 sm:p-5">No comments in this wave yet.</p>
              ) : (
                <ul className="divide-y divide-neutral-100">
                  {comments.slice(0, 6).map((r) => (
                    <li key={r.id}>
                      <Link href={`/surveys/${r.id}`} className="block px-4 py-3 transition hover:bg-brand-50/60 sm:px-5">
                        <p className="text-sm text-brand-950">&ldquo;{r.voice ?? r.declineCause}&rdquo;</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-500">
                          <b className="text-brand-900">{r.shopName}</b>
                          <span>{r.area}</span>
                          <span>{day(r.visitedAt)}</span>
                          {themesOf(r.voice, r.declineCause).map((t) => (
                            <span key={t} className="rounded-full bg-purple-50 px-1.5 py-0.5 font-bold text-purple-800">
                              {themeLabel(t)}
                            </span>
                          ))}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <p className="text-center text-xs text-neutral-400 print:hidden">
            <Link href={`/surveys/responses?wave=${selected.id}`} className="font-bold text-brand-700 hover:underline">
              Browse all {cur.shops} answers in {selected.name}
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

function ChangeList({ items, label, tone }: { items: ShopChange[]; label: string; tone: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <div className={`text-2xl font-extrabold tabular-nums ${tone === "good" ? "text-emerald-700" : items.length ? "text-red-700" : "text-neutral-300"}`}>
        {items.length > 0 && (tone === "good" ? "+" : "-")}
        {items.length}
      </div>
      <div className="text-[11px] font-bold text-neutral-500">{label}</div>
      <ul className="mt-1.5 space-y-1">
        {items.slice(0, 4).map((i) => (
          <li key={i.responseId}>
            <Link href={`/shops/${i.shopId}`} className="block truncate text-xs text-brand-900 hover:underline" title={`${i.shopName}, ${i.area}: ${i.detail}`}>
              {i.shopName} <span className="text-neutral-400">· {i.detail}</span>
            </Link>
          </li>
        ))}
        {items.length > 4 && <li className="text-[11px] text-neutral-400">and {items.length - 4} more</li>}
      </ul>
    </div>
  );
}

function ChangePair({ title, gained, lost, gainedLabel, lostLabel }: { title: string; gained: ShopChange[]; lost: ShopChange[]; gainedLabel: string; lostLabel: string }) {
  return (
    <div className="p-4 sm:p-5">
      <h3 className="mb-2 text-sm font-extrabold text-brand-950">{title}</h3>
      <div className="grid grid-cols-2 gap-3">
        <ChangeList items={gained} label={gainedLabel} tone="good" />
        <ChangeList items={lost} label={lostLabel} tone="bad" />
      </div>
    </div>
  );
}

function SectionTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 pt-2 text-xs font-extrabold uppercase tracking-[0.14em] text-brand-700 break-after-avoid">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-[10px] text-white">{n}</span>
      {title}
    </h2>
  );
}

function Pct({ v, strong = false, last = false }: { v: number | null; strong?: boolean; last?: boolean }) {
  return (
    <td className={`py-2 text-right ${last ? "px-4 sm:px-5" : "px-2"} ${strong ? "font-extrabold text-brand-950" : "text-neutral-700"}`}>
      {v === null ? <span className="text-neutral-300">n/a</span> : `${v}%`}
    </td>
  );
}

function FollowList({
  title,
  hint,
  items,
  tint,
}: {
  title: string;
  hint: string;
  items: { row: { id: string; shopId: string; shopName: string; area: string }; note: string }[];
  tint: string;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 px-4 pt-3 sm:px-5">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
          <span className="h-2 w-2 rounded-full" style={{ background: tint }} />
          {title}
        </h3>
        <span className="text-xs font-extrabold tabular-nums text-neutral-500">{items.length}</span>
      </div>
      <p className="px-4 text-[11px] text-neutral-500 sm:px-5">{hint}</p>
      {items.length === 0 ? (
        <p className="px-4 py-3 text-xs text-neutral-400 sm:px-5">None in this wave.</p>
      ) : (
        <ul className="py-1.5">
          {items.slice(0, 8).map(({ row, note }) => (
            <li key={row.id}>
              <Link href={`/shops/${row.shopId}`} className="block px-4 py-1.5 transition hover:bg-brand-50/60 sm:px-5">
                <div className="truncate text-sm font-bold text-brand-950">
                  {row.shopName} <span className="font-normal text-neutral-400">· {row.area}</span>
                </div>
                <div className="truncate text-[11px] text-neutral-500">{note}</div>
              </Link>
            </li>
          ))}
          {items.length > 8 && <li className="px-4 py-1 text-[11px] font-bold text-neutral-400 sm:px-5">and {items.length - 8} more</li>}
        </ul>
      )}
    </div>
  );
}
