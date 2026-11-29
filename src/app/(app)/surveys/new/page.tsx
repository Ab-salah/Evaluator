import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { brandColors } from "@/lib/brand-colors";
import { knownAreas } from "@/lib/survey/data";
import { waveProgress } from "@/lib/survey/progress";
import { blankAnswers, SURVEY_OPERATORS, todayInBahrain } from "@/lib/survey/questions";
import { btn, Card, EmptyState, Icon, Notice, PageHeader } from "@/components/ui";
import { SurveyForm } from "../SurveyForm";

export const metadata: Metadata = { title: "New survey" };
export const dynamic = "force-dynamic";

const keyOf = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export default async function NewSurveyPage({
  searchParams,
}: {
  searchParams: Promise<{ wave?: string; area?: string; date?: string; saved?: string; replaced?: string; shop?: string }>;
}) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const sp = await searchParams;
  // Field users answer in open waves; admins can also correct closed ones.
  const waves = await prisma.surveyWave.findMany({ where: isAdmin ? {} : { status: "OPEN" }, orderBy: { startsOn: "desc" } });

  if (waves.length === 0) {
    return (
      <div>
        <PageHeader title="New survey" back={{ href: "/surveys", label: "Reseller survey" }} />
        <Card>
          <EmptyState
            icon="clipboard"
            title="No survey wave is open"
            action={
              isAdmin ? (
                <Link href="/surveys/waves" className={btn.primary}>
                  <Icon name="plus" className="h-4 w-4" /> Open a wave
                </Link>
              ) : undefined
            }
          >
            {isAdmin ? "Open a wave first, so answers are grouped into it." : "Ask an admin to open the current survey wave."}
          </EmptyState>
        </Card>
      </div>
    );
  }

  const wave = waves.find((w) => w.id === sp.wave) ?? waves.find((w) => w.status === "OPEN") ?? waves[0];
  const today = todayInBahrain();
  const [areas, shops, answeredRows, saved, prefill] = await Promise.all([
    knownAreas(),
    prisma.shop.findMany({ select: { name: true, city: true }, orderBy: { name: "asc" }, take: 3000 }),
    prisma.surveyResponse.findMany({ where: { waveId: { in: waves.map((w) => w.id) } }, select: { id: true, waveId: true, area: true, shop: { select: { name: true } } } }),
    sp.saved ? prisma.surveyResponse.findUnique({ where: { id: sp.saved }, select: { id: true, shopId: true, area: true, submittedById: true, shop: { select: { name: true } } } }) : null,
    sp.shop ? prisma.shop.findUnique({ where: { id: sp.shop }, select: { name: true, city: true } }) : null,
  ]);

  // Shops from the previous wave still to survey, for one-tap picks (open waves only).
  const toVisit = await Promise.all(
    waves
      .filter((w) => w.status === "OPEN" || w.id === wave.id)
      .map(async (w) => ({ waveId: w.id, shops: ((await waveProgress(w.id))?.toVisit ?? []).map((t) => ({ name: t.shopName, area: t.area })) })),
  );
  const area = sp.area ?? prefill?.city ?? "";
  const initial = blankAnswers(wave.id, area, /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") && sp.date! <= today ? sp.date! : today);
  if (prefill) initial.shopName = prefill.name;
  const doneHere = area
    ? answeredRows.filter((r) => r.waveId === wave.id && keyOf(r.area) === keyOf(area)).length
    : answeredRows.filter((r) => r.waveId === wave.id).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ href: "/surveys", label: "Reseller survey" }}
        title="New survey"
        subtitle={`${wave.name}${area ? ` · ${area}` : ""} · ${doneHere} shop${doneHere === 1 ? "" : "s"} surveyed ${area ? "in this area" : "in this wave"} so far`}
      />

      {saved && (
        <div className="mb-4">
          <Notice
            tone="success"
            title={`Saved ${saved.shop.name}${sp.replaced ? " (earlier answers replaced)" : ""}`}
            action={
              <div className="flex gap-1">
                <Link href={`/surveys/${saved.id}`} className={btn.ghost}>
                  View
                </Link>
                <Link href={`/submit?shop=${saved.shopId}`} className={btn.ghost} title="Photograph the shop front for a visibility score">
                  <Icon name="camera" className="h-4 w-4" /> Photo
                </Link>
              </div>
            }
          >
            Ready for the next shop in {saved.area}.
          </Notice>
        </div>
      )}

      <SurveyForm
        key={sp.saved ?? "new"}
        initial={initial}
        waves={waves.map((w) => ({ id: w.id, name: w.name, status: w.status }))}
        areas={areas}
        shops={shops.map((s) => ({ name: s.name, area: s.city }))}
        answered={answeredRows.map((r) => ({ waveId: r.waveId, key: `${keyOf(r.shop.name)}|${keyOf(r.area)}`, id: r.id }))}
        homeBrand={HOME_BRAND}
        colors={brandColors([...SURVEY_OPERATORS])}
        cancelHref="/surveys"
        toVisit={toVisit}
        draft={{ key: `ve-survey-draft:${user.id}`, clear: Boolean(sp.saved) }}
      />
    </div>
  );
}
