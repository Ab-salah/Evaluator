import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { brandColors } from "@/lib/brand-colors";
import { answersOf, getSurveyResponse, knownAreas } from "@/lib/survey/data";
import { SURVEY_OPERATORS } from "@/lib/survey/questions";
import { PageHeader } from "@/components/ui";
import { SurveyForm } from "../../SurveyForm";

export const metadata: Metadata = { title: "Edit survey" };
export const dynamic = "force-dynamic";

const keyOf = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export default async function EditSurveyPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const r = await getSurveyResponse(id);
  if (!r) notFound();
  const isAdmin = user.role === "ADMIN";
  if (!isAdmin && r.submittedById !== user.id) redirect(`/surveys/${id}`);

  const waves = await prisma.surveyWave.findMany({
    where: isAdmin ? {} : { OR: [{ status: "OPEN" }, { id: r.waveId }] },
    orderBy: { startsOn: "desc" },
  });
  const [areas, shops, answeredRows] = await Promise.all([
    knownAreas(),
    prisma.shop.findMany({ select: { name: true, city: true }, orderBy: { name: "asc" }, take: 3000 }),
    prisma.surveyResponse.findMany({ where: { waveId: { in: waves.map((w) => w.id) } }, select: { id: true, waveId: true, area: true, shop: { select: { name: true } } } }),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: `/surveys/${id}`, label: r.shop.name }} title="Edit survey" subtitle={`${r.wave.name} · ${r.area}`} />
      <SurveyForm
        initial={answersOf(r)}
        waves={waves.map((w) => ({ id: w.id, name: w.name, status: w.status }))}
        areas={areas}
        shops={shops.map((s) => ({ name: s.name, area: s.city }))}
        answered={answeredRows.map((x) => ({ waveId: x.waveId, key: `${keyOf(x.shop.name)}|${keyOf(x.area)}`, id: x.id }))}
        homeBrand={HOME_BRAND}
        colors={brandColors([...SURVEY_OPERATORS])}
        cancelHref={`/surveys/${id}`}
      />
    </div>
  );
}
