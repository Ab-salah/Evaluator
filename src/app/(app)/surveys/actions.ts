"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { dropEmptyShops, saveSurveyAnswers } from "@/lib/survey/data";
import {
  BRANDING,
  COVERAGE,
  missingAnswers,
  RATINGS,
  SIGN_BOARDS,
  SURVEY_OPERATORS,
  WANTS_SIGN,
  type SurveyAnswers,
} from "@/lib/survey/questions";

export type SurveyFormState = { error?: string; missing?: string[] } | undefined;

const codes = (list: { code: string }[]) => new Set(list.map((o) => o.code));
const VALID = {
  branding: codes(BRANDING),
  rating: codes(RATINGS),
  coverage: codes(COVERAGE),
  sign: codes(SIGN_BOARDS),
  wants: codes(WANTS_SIGN),
  operator: new Set<string>(SURVEY_OPERATORS),
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const pick = (v: unknown, allowed: Set<string>) => (typeof v === "string" && allowed.has(v) ? v : null);

/** Rebuilds the answers from what the browser sent, keeping only valid values. */
function clean(input: unknown): SurveyAnswers {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const ops = (a.operators && typeof a.operators === "object" ? a.operators : {}) as Record<string, Record<string, unknown> | undefined>;
  const today = new Date(Date.now() + 3 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const visitedOn = str(a.visitedOn, 10);
  return {
    id: str(a.id, 40) || undefined,
    waveId: str(a.waveId, 40),
    area: str(a.area, 60).replace(/\s+/g, " "),
    // A visit can't be in the future (one day of slack for time zones).
    visitedOn: /^\d{4}-\d{2}-\d{2}$/.test(visitedOn) && visitedOn <= today ? visitedOn : "",
    shopName: str(a.shopName, 120).replace(/\s+/g, " "),
    signBoard: pick(a.signBoard, VALID.sign),
    operators: Object.fromEntries(
      SURVEY_OPERATORS.map((op) => {
        const o = ops[op] ?? {};
        const sim = o.sim === true;
        return [op, { branding: pick(o.branding, VALID.branding), sim, mrs: sim ? pick(o.mrs, VALID.rating) : null, coverage: pick(o.coverage, VALID.coverage) }];
      }),
    ),
    mostSold: pick(a.mostSold, VALID.operator),
    mostSoldReason: str(a.mostSoldReason, 200) || null,
    wantsHomeSign: pick(a.wantsHomeSign, VALID.wants),
    declineCause: str(a.declineCause, 2000),
    helpSellMore: str(a.helpSellMore, 200) || null,
    voice: str(a.voice, 2000),
  };
}

export async function saveSurvey(_prev: SurveyFormState, input: SurveyAnswers): Promise<SurveyFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session ended. Sign in again, then save." };
  const a = clean(input);
  const missing = missingAnswers(a);
  if (missing.length > 0) {
    return { error: `${missing.length} question${missing.length === 1 ? " still needs" : "s still need"} an answer. They are marked in red.`, missing };
  }

  const wave = await prisma.surveyWave.findUnique({ where: { id: a.waveId } });
  if (!wave) return { error: "That survey wave no longer exists. Pick another wave.", missing: ["waveId"] };
  if (wave.status !== "OPEN" && user.role !== "ADMIN") {
    return { error: `${wave.name} is closed, so answers can't be added. Ask an admin to reopen it.`, missing: ["waveId"] };
  }
  if (a.id) {
    const existing = await prisma.surveyResponse.findUnique({ where: { id: a.id }, select: { submittedById: true } });
    if (!existing) return { error: "These answers were deleted in the meantime." };
    if (user.role !== "ADMIN" && existing.submittedById !== user.id) return { error: "You can only edit the surveys you entered." };
  }

  const result = await saveSurveyAnswers(a, user.id, HOME_BRAND);
  if (!result.ok) return { error: result.error };
  revalidatePath("/surveys", "layout");
  revalidatePath("/shops", "layout");

  if (a.id) redirect(`/surveys/${a.id}?saved=1`);
  const next = new URLSearchParams({ wave: a.waveId, area: a.area, date: a.visitedOn, saved: result.id });
  if (!result.created) next.set("replaced", "1");
  redirect(`/surveys/new?${next}`);
}

export async function deleteSurvey(id: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session ended. Sign in again." };
  const r = await prisma.surveyResponse.findUnique({ where: { id }, select: { submittedById: true, shopId: true } });
  if (!r) return { error: "Already deleted." };
  if (user.role !== "ADMIN" && r.submittedById !== user.id) return { error: "You can only delete the surveys you entered." };
  await prisma.surveyResponse.delete({ where: { id } });
  await dropEmptyShops([r.shopId]);
  revalidatePath("/surveys", "layout");
  revalidatePath("/shops", "layout");
  redirect("/surveys/responses?deleted=1");
}
