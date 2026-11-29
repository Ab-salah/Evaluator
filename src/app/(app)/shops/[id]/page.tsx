import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getMatrixRules } from "@/lib/matrix";
import { getKnownBrands } from "@/lib/brands";
import { brandColors, colorFor } from "@/lib/brand-colors";
import { maxScoreFor, shareOfVisibility } from "@/lib/scoring";
import { actionPlan, HOME_BRAND } from "@/lib/action-plan";
import { brandsOf, getShopDetail, SCORED_STATUSES } from "@/lib/shops";
import { brandingLabel, NOT_AVAILABLE, RATING_COLORS, ratingLabel, reasonLabel, signBoardLabel, SURVEY_OPERATORS } from "@/lib/survey/questions";
import { ActionPlanCard } from "@/components/ActionPlanCard";
import { AuditRow } from "@/components/AuditRow";
import { TrendChart } from "@/components/TrendChart";
import { btn, Card, CardHeader, Icon, Notice, PageHeader, Photo } from "@/components/ui";

export const metadata: Metadata = { title: "Shop" };
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: process.env.TZ || "Asia/Bahrain" });

function RatingDot({ code }: { code: string | null }) {
  if (!code) return <span className="text-neutral-300">n/a</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <span className="h-2 w-2 rounded-full" style={{ background: RATING_COLORS[code] ?? "#8a93b3" }} />
      {code === NOT_AVAILABLE ? "N/A" : ratingLabel(code)}
    </span>
  );
}

export default async function ShopPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const isAdmin = user.role === "ADMIN";
  const shop = await getShopDetail(id);
  if (!shop || (shop.submissions.length === 0 && shop.surveys.length === 0)) notFound();

  const [rules, knownBrands] = await Promise.all([getMatrixRules(), getKnownBrands()]);
  const colors = brandColors([...new Set([...knownBrands, ...SURVEY_OPERATORS])]);
  const maxScore = maxScoreFor(rules);

  const scored = shop.submissions.filter((s) => SCORED_STATUSES.has(s.status));
  const latest = scored[0] ?? null;
  const latestBrands = latest ? brandsOf(latest.brandScores) : [];
  const share = shareOfVisibility(latestBrands);
  const plan = latest ? actionPlan(latestBrands, rules) : null;
  const located = shop.submissions.find((s) => s.latitude != null && s.longitude != null);
  const mapUrl = located ? `https://www.google.com/maps?q=${located.latitude},${located.longitude}` : null;
  const survey = shop.surveys[0] ?? null;
  const visits = [...shop.submissions.map((s) => s.createdAt), ...shop.surveys.map((s) => s.visitedAt)].sort((a, b) => a.getTime() - b.getTime());

  // Score per scored audit, oldest first; an operator missing from an audit scored 0 there.
  const history = [...scored].reverse();
  const operators = [...new Set(history.flatMap((s) => s.brandScores.map((b) => b.brand)))];
  const series = operators
    .map((brand) => ({
      name: brand,
      color: colorFor(colors, brand),
      values: history.map((s) => s.brandScores.find((b) => b.brand === brand)?.finalScore ?? 0),
    }))
    .sort((a, b) => b.values[b.values.length - 1] - a.values[a.values.length - 1]);

  const photo = latest?.imagePath ?? shop.submissions[0]?.imagePath ?? null;

  return (
    <div>
      <PageHeader
        back={{ href: "/shops", label: "Shops" }}
        title={shop.name}
        subtitle={[...new Set([shop.code, shop.address, shop.city, shop.region].filter(Boolean))].join(" · ") || undefined}
        action={
          <div className="flex flex-wrap gap-2">
            {mapUrl && (
              <a href={mapUrl} target="_blank" rel="noreferrer" className={btn.secondary}>
                <Icon name="map-pin" className="h-4 w-4" /> Map
              </a>
            )}
            <Link href={`/surveys/new?shop=${shop.id}`} className={btn.secondary}>
              <Icon name="clipboard" className="h-4 w-4" /> Survey
            </Link>
            <Link href={`/submit?shop=${shop.id}`} className={btn.primary}>
              <Icon name="camera" className="h-4 w-4" /> {shop.submissions.length ? "Audit again" : "Photo audit"}
            </Link>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-8 lg:self-start">
          {photo ? (
            <a href={photo} target="_blank" rel="noreferrer" title="Open full-size photo" className="block overflow-hidden rounded-2xl bg-brand-950">
              <Photo src={photo} alt={shop.name} className="max-h-[45vh] w-full object-contain lg:max-h-[60vh]" />
            </a>
          ) : (
            <Card className="flex flex-col items-center px-6 py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Icon name="camera" className="h-7 w-7" />
              </span>
              <p className="mt-3 font-bold text-brand-950">No photo audit yet</p>
              <p className="mt-1 max-w-xs text-sm text-neutral-500">Photograph the shop front to score each operator&apos;s visibility here.</p>
              <Link href={`/submit?shop=${shop.id}`} className={`${btn.primary} mt-4`}>
                <Icon name="camera" className="h-4 w-4" /> Photo audit
              </Link>
            </Card>
          )}
          <Card className="grid grid-cols-3 divide-x divide-neutral-100 text-center">
            <div className="px-2 py-3">
              <div className="text-xl font-extrabold text-brand-950">
                {shop.submissions.length}
                <span className="text-neutral-300"> / </span>
                {shop.surveys.length}
              </div>
              <div className="text-[11px] font-bold text-neutral-500">audits / surveys</div>
            </div>
            <div className="px-2 py-3">
              <div className="text-sm font-extrabold text-brand-950">{day(visits[0])}</div>
              <div className="text-[11px] font-bold text-neutral-500">first visit</div>
            </div>
            <div className="px-2 py-3">
              <div className="text-sm font-extrabold text-brand-950">{day(visits[visits.length - 1])}</div>
              <div className="text-[11px] font-bold text-neutral-500">latest visit</div>
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {shop.submissions.length > 0 && !latest && (
            <Notice tone="info" title="Not scored yet">
              This shop&apos;s audit is still being scored or is waiting for an admin. Its standing appears here once it has a score.
            </Notice>
          )}

          {latest && (
            <Card>
              <CardHeader
                title="Current standing"
                subtitle={`From the photo audit on ${day(latest.createdAt)}. Each operator is scored out of ${maxScore}.`}
                action={
                  isAdmin || latest.submittedById === user.id ? (
                    <Link href={`/submissions/${latest.id}`} className={btn.ghost}>
                      Open audit
                    </Link>
                  ) : undefined
                }
              />
              <div className="p-4 sm:p-5">
                {share.length > 0 ? (
                  <>
                    <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-neutral-100">
                      {share.map((line) => (
                        <div
                          key={line.brand}
                          className="h-full animate-grow first:rounded-l-full last:rounded-r-full"
                          style={{ width: `${line.sharePercent}%`, background: colorFor(colors, line.brand) }}
                          title={`${line.brand} ${line.sharePercent}%`}
                        />
                      ))}
                    </div>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {share.map((line, i) => (
                        <li key={line.brand} className="flex items-center gap-2">
                          <span className="w-4 text-center text-xs font-extrabold text-neutral-400">{i + 1}</span>
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorFor(colors, line.brand) }} />
                          <b className="flex-1 text-brand-950">{line.brand}</b>
                          <span className="tabular-nums text-neutral-500">
                            {line.score} pts · {line.sharePercent}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-sm text-neutral-500">No operator branding was found in the latest audit.</p>
                )}
              </div>
            </Card>
          )}

          {plan && <ActionPlanCard plan={plan} color={colorFor(colors, plan.brand)} />}

          <Card>
            <CardHeader
              title="Reseller survey"
              subtitle={survey ? `${survey.wave.name}, visited ${day(survey.visitedAt)}${survey.submittedBy ? ` by ${survey.submittedBy.name}` : ""}.` : "Not surveyed yet."}
              action={
                survey ? (
                  <Link href={`/surveys/${survey.id}`} className={btn.ghost}>
                    Open answers
                  </Link>
                ) : (
                  <Link href={`/surveys/new?shop=${shop.id}`} className={btn.ghost}>
                    Survey now
                  </Link>
                )
              }
            />
            {survey && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead>
                      <tr className="text-left text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                        <th className="px-4 pb-1.5 pt-3 sm:px-5">Operator</th>
                        <th className="px-2 pb-1.5 pt-3">Branding</th>
                        <th className="px-2 pb-1.5 pt-3">SIMs</th>
                        <th className="px-2 pb-1.5 pt-3">Device</th>
                        <th className="px-4 pb-1.5 pt-3 sm:px-5">Coverage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SURVEY_OPERATORS.map((op) => {
                        const o = survey.operators.find((x) => x.operator === op);
                        return (
                          <tr key={op} className="border-t border-neutral-50">
                            <td className="px-4 py-2 sm:px-5">
                              <span className="flex items-center gap-2 font-extrabold text-brand-950">
                                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorFor(colors, op) }} />
                                {op}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-brand-950">{brandingLabel(o?.branding)}</td>
                            <td className="px-2 py-2">{o?.simAvailable ? <b className="text-emerald-700">Sold</b> : <span className="text-neutral-400">No</span>}</td>
                            <td className="px-2 py-2">
                              <RatingDot code={o?.mrs ?? null} />
                            </td>
                            <td className="px-4 py-2 sm:px-5">
                              <RatingDot code={o?.coverage ?? null} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="space-y-1.5 border-t border-neutral-100 px-4 py-3 text-sm sm:px-5">
                  <p>
                    <span className="text-neutral-500">Most sold:</span>{" "}
                    <b className="text-brand-950">{survey.mostSold ?? "Not answered"}</b>
                    {survey.mostSoldReason && <span className="text-neutral-600"> ({reasonLabel(survey.mostSoldReason).toLowerCase()})</span>}
                    <span className="text-neutral-300"> · </span>
                    <span className="text-neutral-500">Sign board:</span> <b className="text-brand-950">{signBoardLabel(survey.signBoard)}</b>
                  </p>
                  {survey.voice && <p className="text-brand-900">&ldquo;{survey.voice}&rdquo;</p>}
                </div>
                {shop.surveys.length > 1 && (
                  <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
                    {shop.surveys.map((s) => {
                      const homeOp = s.operators.find((o) => o.operator === HOME_BRAND);
                      return (
                        <li key={s.id}>
                          <Link href={`/surveys/${s.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-brand-50/60 sm:px-5">
                            <span className="w-14 shrink-0 text-xs font-extrabold text-brand-700">{s.wave.shortName}</span>
                            <span className="min-w-0 flex-1 truncate text-neutral-600">
                              <b className="text-brand-950">{s.mostSold ?? "n/a"}</b> most sold · {HOME_BRAND} {brandingLabel(homeOp?.branding).toLowerCase()} branding
                              {homeOp?.simAvailable ? "" : `, no ${HOME_BRAND} SIMs`}
                            </span>
                            <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-neutral-300" />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </Card>

          {shop.submissions.length > 0 && (
            <Card>
              <CardHeader title="Score history" subtitle="Each operator's score at every scored photo audit of this shop." />
              <div className="p-4 sm:p-5">
                {history.length >= 2 ? (
                  <TrendChart
                    labels={history.map((s) => day(s.createdAt))}
                    series={series}
                    caption={`Score history for ${shop.name}: ${series.map((s) => `${s.name} ${s.values[s.values.length - 1]}`).join(", ")} at the latest audit.`}
                  />
                ) : (
                  <p className="text-sm text-neutral-500">The trend appears after this shop&apos;s second scored audit.</p>
                )}
              </div>
            </Card>
          )}

          {shop.submissions.length > 0 && (
            <Card>
              <CardHeader title="Photo audits" subtitle={isAdmin ? undefined : "You can open the audits you submitted."} />
              <ul className="divide-y divide-neutral-100">
                {shop.submissions.map((a) => (
                  <AuditRow
                    key={a.id}
                    a={{ ...a, shop: { name: shop.name, city: shop.city } }}
                    colors={colors}
                    audience={isAdmin ? "admin" : "user"}
                    linkable={isAdmin || a.submittedById === user.id}
                  />
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
