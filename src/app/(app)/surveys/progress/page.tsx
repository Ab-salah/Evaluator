import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { brandColors } from "@/lib/brand-colors";
import { pct } from "@/lib/survey/analysis";
import { waveProgress } from "@/lib/survey/progress";
import { SURVEY_OPERATORS } from "@/lib/survey/questions";
import { timeAgo } from "@/components/AuditRow";
import { StatTile } from "@/components/SurveyCharts";
import { btn, Card, CardHeader, EmptyState, Icon, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Wave progress" };
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: process.env.TZ || "Asia/Bahrain" });
const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
    on ? "bg-brand-700 text-white" : "bg-white text-brand-900 ring-1 ring-neutral-200 hover:bg-brand-50"
  }`;

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ wave?: string; area?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const waves = await prisma.surveyWave.findMany({ orderBy: { startsOn: "desc" }, select: { id: true, name: true, status: true } });
  if (waves.length === 0) {
    return (
      <div>
        <PageHeader title="Wave progress" back={{ href: "/surveys", label: "Reseller survey" }} />
        <Card>
          <EmptyState icon="calendar" title="No survey waves yet">
            Progress shows here once a wave is open.
          </EmptyState>
        </Card>
      </div>
    );
  }
  const selected = waves.find((w) => w.id === sp.wave) ?? waves.find((w) => w.status === "OPEN") ?? waves[0];
  const p = (await waveProgress(selected.id))!;
  const colors = brandColors([...SURVEY_OPERATORS]);
  const area = p.areas.find((a) => a.area.toLowerCase() === (sp.area ?? "").toLowerCase())?.area ?? "";
  const list = area ? p.toVisit.filter((t) => t.area === area) : p.toVisit;
  const groups = [...new Set(list.map((t) => t.area))];
  const href = (patch: { wave?: string; area?: string }) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ wave: selected.id, area: area || undefined, ...patch })) if (v) q.set(k, v);
    return `/surveys/progress?${q}`;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: `/surveys?wave=${selected.id}`, label: "Survey report" }}
        title="Wave progress"
        subtitle={
          p.previous
            ? `${p.wave.name} against the shops surveyed in ${p.previous.name}.`
            : `${p.wave.name}. There is no earlier wave to compare with, so every shop counts as new.`
        }
        action={
          p.wave.status === "OPEN" ? (
            <Link href={`/surveys/new?wave=${selected.id}${area ? `&area=${encodeURIComponent(area)}` : ""}`} className={btn.primary}>
              <Icon name="clipboard" className="h-4 w-4" /> New survey
            </Link>
          ) : undefined
        }
      />

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {waves.map((w) => (
          <Link key={w.id} href={href({ wave: w.id, area: undefined })} className={chip(w.id === selected.id)}>
            {w.name}
            {w.status === "OPEN" && <span className={`h-1.5 w-1.5 rounded-full ${w.id === selected.id ? "bg-zain-lime" : "bg-emerald-500"}`} title="Open" />}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Shops surveyed" value={p.done} hint={p.wave.status === "OPEN" ? "so far" : "in this wave"} />
        <StatTile
          label={p.previous ? `Revisited from ${p.previous.shortName}` : "Revisited"}
          value={p.previous ? `${pct(p.revisited, p.expected) ?? 0}%` : "n/a"}
          hint={p.previous ? `${p.revisited} of ${p.expected} shops` : undefined}
          accent="#23aeb7"
        />
        <StatTile label="New shops" value={p.newShops} hint={p.previous ? `not surveyed in ${p.previous.shortName}` : undefined} accent="#c3d534" />
        <StatTile label="Still to visit" value={p.toVisit.length} hint={p.previous ? `from ${p.previous.shortName}` : undefined} accent="#ab1368" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="By area" subtitle={p.previous ? `Shops revisited out of those surveyed in ${p.previous.shortName}, plus new ones. Tap an area to see what's left.` : undefined} />
          <ul className="space-y-1 p-2">
            {p.areas.map((a) => {
              const share = a.expected ? Math.min(100, (a.revisited / a.expected) * 100) : 100;
              return (
                <li key={a.area}>
                  <Link
                    href={href({ area: area === a.area ? undefined : a.area })}
                    className={`block rounded-xl px-3 py-2 transition ${area === a.area ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-canvas"}`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-bold text-brand-950">{a.area}</span>
                      <span className="tabular-nums text-neutral-600">
                        {a.expected > 0 ? (
                          <>
                            <b className="text-brand-950">{a.revisited}</b> of {a.expected}
                          </>
                        ) : (
                          <b className="text-brand-950">{a.done}</b>
                        )}
                        {a.newShops > 0 && <span className="text-[11px] text-emerald-700"> + {a.newShops} new</span>}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
                      <div className="h-full animate-grow rounded-full" style={{ width: `${share}%`, background: share >= 100 ? "#2e9e6b" : "#344c98" }} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader title="By surveyor" subtitle="Shops each person surveyed in this wave." />
          {p.reps.length === 0 ? (
            <p className="p-4 text-sm text-neutral-500 sm:p-5">Nobody has surveyed a shop in this wave yet.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-neutral-100 text-left text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                  <th className="px-4 py-2.5 sm:px-5">Name</th>
                  <th className="px-2 py-2.5 text-right">Shops</th>
                  <th className="px-2 py-2.5 text-right">Today</th>
                  <th className="px-4 py-2.5 text-right sm:px-5">Last visit</th>
                </tr>
              </thead>
              <tbody>
                {p.reps.map((r) => (
                  <tr key={r.name} className="border-b border-neutral-50 last:border-0">
                    <td className="px-4 py-2.5 font-bold text-brand-950 sm:px-5">{r.name}</td>
                    <td className="px-2 py-2.5 text-right">{r.shops}</td>
                    <td className="px-2 py-2.5 text-right">{r.today || <span className="text-neutral-300">0</span>}</td>
                    <td className="px-4 py-2.5 text-right text-neutral-500 sm:px-5">{timeAgo(r.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`Still to visit${area ? ` in ${area}` : ""}`}
          subtitle={
            p.previous
              ? `Shops surveyed in ${p.previous.shortName} and not yet in ${p.wave.shortName}${p.wave.status === "OPEN" ? ". Tap Survey to start one with its name filled in." : "."}`
              : "Nothing to compare with yet."
          }
          action={
            area ? (
              <Link href={href({ area: undefined })} className={btn.ghost}>
                All areas
              </Link>
            ) : undefined
          }
        />
        {list.length === 0 ? (
          <EmptyState icon="check-circle" title={p.previous ? "Every shop has been revisited" : "Nothing to show"}>
            {p.previous ? `All shops from ${p.previous.shortName}${area ? ` in ${area}` : ""} have answers in ${p.wave.shortName}.` : undefined}
          </EmptyState>
        ) : (
          <div className="divide-y divide-neutral-100">
            {groups.map((g) => (
              <div key={g}>
                <div className="bg-canvas/70 px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-neutral-500 sm:px-5">
                  {g} · {list.filter((t) => t.area === g).length}
                </div>
                <ul className="divide-y divide-neutral-50">
                  {list
                    .filter((t) => t.area === g)
                    .map((t) => (
                      <li key={t.shopId} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                        <div className="min-w-0 flex-1">
                          <Link href={`/shops/${t.shopId}`} className="block truncate font-bold text-brand-950 hover:underline">
                            {t.shopName}
                          </Link>
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500">
                            <span>Last surveyed {day(t.lastVisitedAt)}</span>
                            {t.lastMostSold && (
                              <span className="inline-flex items-center gap-1">
                                <span className="h-2 w-2 rounded-full" style={{ background: colors[t.lastMostSold] ?? "#8a93b3" }} />
                                {t.lastMostSold} most sold
                              </span>
                            )}
                            {t.lastBy && <span>by {t.lastBy}</span>}
                          </div>
                        </div>
                        {p.wave.status === "OPEN" && (
                          <Link href={`/surveys/new?wave=${p.wave.id}&shop=${t.shopId}&area=${encodeURIComponent(t.area)}`} className={btn.secondary}>
                            <Icon name="clipboard" className="h-4 w-4" /> Survey
                          </Link>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
