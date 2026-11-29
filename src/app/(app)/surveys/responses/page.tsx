import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { brandColors } from "@/lib/brand-colors";
import { getSurveyRows } from "@/lib/survey/data";
import { parseSurveyFilter, surveyWhere } from "@/lib/survey/filter";
import { signBoardLabel, SURVEY_OPERATORS } from "@/lib/survey/questions";
import { themeLabel, themesOf, VOICE_THEMES } from "@/lib/survey/themes";
import { timeAgo } from "@/components/AuditRow";
import { btn, Card, EmptyState, Icon, input, Notice, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Survey answers" };
export const dynamic = "force-dynamic";

const PAGE = 40;
const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition ${
    on ? "bg-brand-700 text-white" : "bg-white text-brand-900 ring-1 ring-neutral-200 hover:bg-brand-50"
  }`;

export default async function SurveyResponsesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = parseSurveyFilter(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const colors = brandColors([...SURVEY_OPERATORS]);

  const [waves, matched] = await Promise.all([
    prisma.surveyWave.findMany({ orderBy: { startsOn: "desc" }, include: { _count: { select: { responses: true } } } }),
    getSurveyRows(surveyWhere(f, user.id), 5000),
  ]);
  const rows = f.theme ? matched.filter((r) => themesOf(r.voice, r.declineCause).includes(f.theme)) : matched;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const wave = waves.find((w) => w.id === f.wave);
  const areas = f.wave
    ? await prisma.surveyResponse.groupBy({ by: ["area"], where: { waveId: f.wave }, _count: { _all: true }, orderBy: { area: "asc" } })
    : [];

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      wave: f.wave || undefined,
      area: f.area || undefined,
      q: f.q || undefined,
      sold: f.sold || undefined,
      theme: f.theme || undefined,
      voice: f.voice && !f.theme ? "1" : undefined,
      mine: f.mine ? "1" : undefined,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/surveys/responses${s ? `?${s}` : ""}`;
  };
  const filtered = Boolean(f.area || f.q || f.sold || f.theme || f.voice || f.mine);

  return (
    <div>
      <PageHeader
        back={{ href: f.wave ? `/surveys?wave=${f.wave}` : "/surveys", label: "Reseller survey" }}
        title="Survey answers"
        subtitle={`${rows.length} shop${rows.length === 1 ? "" : "s"}${wave ? ` in ${wave.name}` : " across all waves"}${f.theme ? `, mentioning ${themeLabel(f.theme).toLowerCase()}` : ""}`}
        action={
          <div className="flex flex-wrap gap-2">
            {rows.length > 0 && (
              <a href={href({ page: undefined }).replace("/surveys/responses", "/api/surveys/export")} className={btn.secondary} download>
                <Icon name="download" className="h-4 w-4" /> Export
              </a>
            )}
            <Link href={`/surveys/new${f.wave ? `?wave=${f.wave}` : ""}`} className={btn.primary}>
              <Icon name="clipboard" className="h-4 w-4" /> New survey
            </Link>
          </div>
        }
      />

      {sp.deleted && (
        <div className="mb-4">
          <Notice tone="success">The answers were deleted.</Notice>
        </div>
      )}

      <div className="mb-4 space-y-2.5">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <Link href={href({ wave: undefined, area: undefined, page: undefined })} className={chip(!f.wave)}>
            All waves
          </Link>
          {waves.map((w) => (
            <Link key={w.id} href={href({ wave: w.id, area: undefined, page: undefined })} className={chip(f.wave === w.id)}>
              {w.name} <span className="opacity-60">{w._count.responses}</span>
            </Link>
          ))}
        </div>
        <form action="/surveys/responses" className="relative">
          {Object.entries({ wave: f.wave, area: f.area, sold: f.sold, theme: f.theme, voice: f.voice && !f.theme ? "1" : "", mine: f.mine ? "1" : "" }).map(([k, v]) =>
            v ? <input key={k} type="hidden" name={k} value={v} /> : null,
          )}
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-neutral-400" />
          <input name="q" defaultValue={f.q} placeholder="Search shop, code, area or comment" className={`${input} pl-11`} />
        </form>
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {SURVEY_OPERATORS.map((op) => (
            <Link
              key={op}
              href={href({ sold: f.sold === op ? undefined : op, page: undefined })}
              className={chip(f.sold === op)}
              style={f.sold === op ? { background: colors[op] } : undefined}
            >
              {op} most sold
            </Link>
          ))}
          <Link href={href({ voice: f.voice && !f.theme ? undefined : "1", theme: undefined, page: undefined })} className={chip(f.voice && !f.theme)}>
            <Icon name="message" className="h-3.5 w-3.5" /> With comments
          </Link>
          <Link href={href({ mine: f.mine ? undefined : "1", page: undefined })} className={chip(f.mine)}>
            Only mine
          </Link>
        </div>
        {(f.voice || f.theme) && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {VOICE_THEMES.map((t) => (
              <Link key={t.key} href={href({ theme: f.theme === t.key ? undefined : t.key, voice: "1", page: undefined })} className={chip(f.theme === t.key)}>
                {t.label}
              </Link>
            ))}
          </div>
        )}
        {areas.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {areas.map((a) => (
              <Link key={a.area} href={href({ area: f.area === a.area ? undefined : a.area, page: undefined })} className={chip(f.area.toLowerCase() === a.area.toLowerCase())}>
                {a.area} <span className="opacity-60">{a._count._all}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Card>
        {shown.length === 0 ? (
          <EmptyState
            icon="clipboard"
            title={filtered ? "No answers match" : "No survey answers yet"}
            action={
              filtered ? (
                <Link href={href({ area: undefined, q: undefined, sold: undefined, theme: undefined, voice: undefined, mine: undefined, page: undefined })} className={btn.secondary}>
                  Clear filters
                </Link>
              ) : (
                <Link href="/surveys/new" className={btn.primary}>
                  Survey the first shop
                </Link>
              )
            }
          >
            {filtered ? "Try a different search or filter." : "Answers appear here as shops are surveyed."}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {shown.map((r) => {
              const sims = SURVEY_OPERATORS.filter((op) => r.ops[op]?.sim);
              return (
                <li key={r.id}>
                  <Link href={`/surveys/${r.id}`} className="flex items-start gap-3 px-4 py-3 transition hover:bg-brand-50/60 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate font-extrabold text-brand-950">{r.shopName}</span>
                        {r.mostSold && (
                          <span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: colors[r.mostSold] ?? "#8a93b3" }}>
                            {r.mostSold} most sold
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-neutral-500">
                        {r.area} · {timeAgo(r.visitedAt)}
                        {!wave && ` · ${waves.find((w) => w.id === r.waveId)?.shortName ?? ""}`}
                        {r.by ? ` · ${r.by}` : r.source === "IMPORT" ? " · imported" : ""}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                        <span className="inline-flex items-center gap-1">
                          SIMs
                          {sims.length === 0 ? (
                            <b className="text-neutral-400">none</b>
                          ) : (
                            sims.map((op) => <span key={op} className="h-2.5 w-2.5 rounded-full" style={{ background: colors[op] }} title={op} />)
                          )}
                        </span>
                        <span>Sign: {signBoardLabel(r.signBoard)}</span>
                      </div>
                      {(r.voice || r.declineCause) && (
                        <p className="mt-1.5 line-clamp-2 text-sm text-brand-900">&ldquo;{r.voice ?? r.declineCause}&rdquo;</p>
                      )}
                    </div>
                    <Icon name="chevron-right" className="mt-1 h-5 w-5 shrink-0 text-neutral-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href({ page: String(page - 1) })} className={btn.secondary}>
              <Icon name="chevron-left" className="h-4 w-4" /> Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-neutral-500">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: String(page + 1) })} className={btn.secondary}>
              Next <Icon name="chevron-right" className="h-4 w-4" />
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
