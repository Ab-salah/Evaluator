import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { surveyCsv } from "@/lib/survey/csv";
import { parseSurveyFilter, surveyWhere } from "@/lib/survey/filter";
import { themesOf } from "@/lib/survey/themes";

/**
 * Survey answers as a spreadsheet (CSV, opens in Excel), in the same column
 * layout as the team's Google Form export, so existing sheets and pivot
 * tables keep working. Honours the same filters as the answers list.
 */
export async function GET(req: NextRequest) {
  const auth = await apiUser();
  if (auth.error) return auth.error;
  const f = parseSurveyFilter(Object.fromEntries(req.nextUrl.searchParams));

  const [wave, rows] = await Promise.all([
    f.wave ? prisma.surveyWave.findUnique({ where: { id: f.wave }, select: { name: true } }) : null,
    prisma.surveyResponse.findMany({
      where: surveyWhere(f, auth.user.id),
      include: {
        operators: true,
        shop: { select: { name: true, code: true } },
        wave: { select: { name: true, startsOn: true } },
        submittedBy: { select: { name: true } },
      },
      orderBy: [{ visitedAt: "asc" }],
      take: 50_000,
    }),
  ]);
  const picked = f.theme ? rows.filter((r) => themesOf(r.voice, r.declineCause).includes(f.theme)) : rows;
  // Oldest wave first, then in visit order, like the form's own sheet.
  picked.sort((a, b) => a.wave.startsOn.getTime() - b.wave.startsOn.getTime() || a.visitedAt.getTime() - b.visitedAt.getTime());

  const slug = (wave?.name ?? "all-waves").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return new Response(surveyCsv(picked), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="reseller-survey-${slug}${f.area ? `-${f.area.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
