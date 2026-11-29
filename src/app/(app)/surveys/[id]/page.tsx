import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { brandColors } from "@/lib/brand-colors";
import { getSurveyResponse } from "@/lib/survey/data";
import {
  brandingLabel,
  helpLabel,
  NOT_AVAILABLE,
  RATING_COLORS,
  ratingLabel,
  reasonLabel,
  signBoardLabel,
  SURVEY_OPERATORS,
  wantsSignLabel,
} from "@/lib/survey/questions";
import { themeLabel, themesOf } from "@/lib/survey/themes";
import { btn, Card, CardHeader, Icon, Notice, PageHeader } from "@/components/ui";
import { DeleteSurvey } from "./DeleteSurvey";

export const metadata: Metadata = { title: "Survey answers" };
export const dynamic = "force-dynamic";

const when = (d: Date) =>
  d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: process.env.TZ || "Asia/Bahrain" });

function Rating({ code }: { code: string | null }) {
  if (!code) return <span className="text-neutral-300">n/a</span>;
  const color = RATING_COLORS[code] ?? "#8a93b3";
  return (
    <span className="inline-flex items-center gap-1.5 font-bold text-brand-950">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {code === NOT_AVAILABLE ? "Not available" : ratingLabel(code)}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="text-xs font-bold text-neutral-500 sm:w-52 sm:shrink-0 sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 text-sm text-brand-950">{children}</dd>
    </div>
  );
}

export default async function SurveyResponsePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const r = await getSurveyResponse(id);
  if (!r) notFound();
  const canEdit = user.role === "ADMIN" || r.submittedById === user.id;
  const colors = brandColors([...SURVEY_OPERATORS]);
  const op = (name: string) => r.operators.find((o) => o.operator === name);
  const themes = themesOf(r.voice, r.declineCause);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        back={{ href: `/surveys/responses?wave=${r.waveId}`, label: "Survey answers" }}
        title={r.shop.name}
        subtitle={`${r.area} · ${r.wave.name} · visited ${when(r.visitedAt)}${r.submittedBy ? ` by ${r.submittedBy.name}` : r.source === "IMPORT" ? " · imported from a CSV" : ""}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href={`/shops/${r.shopId}`} className={btn.secondary}>
              <Icon name="store" className="h-4 w-4" /> Shop
            </Link>
            {canEdit && (
              <Link href={`/surveys/${r.id}/edit`} className={btn.primary}>
                <Icon name="edit" className="h-4 w-4" /> Edit
              </Link>
            )}
          </div>
        }
      />

      {sp.saved && <Notice tone="success">Changes saved.</Notice>}

      <Card>
        <CardHeader title="Per operator" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-neutral-100 text-left text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-2.5 sm:px-5">Operator</th>
                <th className="px-2 py-2.5">Branding</th>
                <th className="px-2 py-2.5">SIMs</th>
                <th className="px-2 py-2.5">Device (MRS)</th>
                <th className="px-4 py-2.5 sm:px-5">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {SURVEY_OPERATORS.map((name) => {
                const o = op(name);
                return (
                  <tr key={name} className="border-b border-neutral-50 last:border-0">
                    <td className="px-4 py-2.5 sm:px-5">
                      <span className="flex items-center gap-2 font-extrabold text-brand-950">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[name] }} />
                        {name}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 font-bold text-brand-950">{brandingLabel(o?.branding)}</td>
                    <td className="px-2 py-2.5">
                      {o?.simAvailable ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                          <Icon name="check-circle" className="h-4 w-4" /> Sold
                        </span>
                      ) : (
                        <span className="text-neutral-400">Not sold</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      <Rating code={o?.mrs ?? null} />
                    </td>
                    <td className="px-4 py-2.5 sm:px-5">
                      <Rating code={o?.coverage ?? null} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Answers" />
        <dl className="divide-y divide-neutral-100 px-4 sm:px-5">
          <Row label="Sign board">{signBoardLabel(r.signBoard)}</Row>
          <Row label="Most sold connection">
            {r.mostSold ? (
              <span className="inline-flex items-center gap-1.5 font-extrabold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[r.mostSold] ?? "#8a93b3" }} />
                {r.mostSold}
              </span>
            ) : (
              "Not answered"
            )}
          </Row>
          <Row label="Why it sells most">{r.mostSoldReason ? reasonLabel(r.mostSoldReason) : "Not answered"}</Row>
          <Row label={`Would like a ${HOME_BRAND} sign board`}>{wantsSignLabel(r.wantsHomeSign)}</Row>
          {r.helpSellMore && <Row label={`What would help sell ${HOME_BRAND} more`}>{helpLabel(r.helpSellMore)}</Row>}
          <Row label="Cause of decline in sales">{r.declineCause ?? <span className="text-neutral-400">None given</span>}</Row>
        </dl>
      </Card>

      <Card>
        <CardHeader title="Voice of reseller" />
        <div className="p-4 sm:p-5">
          {r.voice ? (
            <>
              <p className="whitespace-pre-line text-[15px] text-brand-950">&ldquo;{r.voice}&rdquo;</p>
              {themes.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {themes.map((t) => (
                    <Link
                      key={t}
                      href={`/surveys/responses?${new URLSearchParams({ wave: r.waveId, theme: t })}`}
                      className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800 hover:bg-purple-100"
                    >
                      {themeLabel(t)}
                    </Link>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-neutral-400">No comment.</p>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/submit?shop=${r.shopId}`} className={btn.secondary}>
          <Icon name="camera" className="h-4 w-4" /> Photograph this shop
        </Link>
        {canEdit && <DeleteSurvey id={r.id} shop={r.shop.name} />}
      </div>
    </div>
  );
}
