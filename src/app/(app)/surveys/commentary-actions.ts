"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { HOME_BRAND } from "@/lib/action-plan";
import { aiEnabled, describeAiError, draftWaveCommentary, plain } from "@/lib/ai-vision";
import { DEMO_MODE } from "@/lib/demo/mode";
import { commentaryInputs, type Commentary } from "@/lib/survey/commentary";

export type DraftResult = { draft?: Commentary; source?: "ai" | "rules"; note?: string; error?: string };

async function admin() {
  const me = await getCurrentUser();
  if (!me || me.role !== "ADMIN") throw new Error("Only admins can write the wave commentary.");
  return me;
}

/**
 * Drafts the observations and priority actions for a wave. Uses AI when it
 * is set up (the simulated AI in demo mode), otherwise fixed rules over the
 * numbers. Nothing is saved: the admin edits the draft and saves it.
 */
export async function draftCommentary(waveId: string): Promise<DraftResult> {
  await admin();
  const inputs = await commentaryInputs(waveId, HOME_BRAND);
  if (!inputs) return { error: "That wave no longer exists." };
  if (inputs.shops === 0) return { error: "This wave has no answers yet, so there is nothing to write about." };

  if (DEMO_MODE) {
    await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1000));
    return { draft: inputs.rules, source: "ai", note: "Drafted by the simulated AI (demo mode) from this wave's figures. Check and edit it before saving." };
  }
  if (await aiEnabled()) {
    try {
      const draft = await draftWaveCommentary(inputs.brief, HOME_BRAND);
      return { draft, source: "ai", note: "Drafted by AI from this wave's figures and comments. Check every line before saving." };
    } catch (err) {
      console.error("[survey commentary] AI draft failed:", err);
      return { draft: inputs.rules, source: "rules", note: `AI drafting didn't work (${describeAiError(err)}), so this draft comes from the numbers alone.` };
    }
  }
  return { draft: inputs.rules, source: "rules", note: "Suggested from the numbers, since AI is off. Edit it before saving." };
}

const tidy = (list: unknown) =>
  (Array.isArray(list) ? list : [])
    .filter((s): s is string => typeof s === "string")
    .map((s) => plain(s).trim().replace(/^([-*•]|\d+[.)])\s*/, "").slice(0, 400))
    .filter(Boolean)
    .slice(0, 10);

/** Saves (or, when both lists are empty, removes) a wave's commentary. */
export async function saveCommentary(waveId: string, value: Commentary): Promise<{ ok?: string; error?: string }> {
  const me = await admin();
  const c = { observations: tidy(value?.observations), actions: tidy(value?.actions) };
  const empty = c.observations.length === 0 && c.actions.length === 0;
  const wave = await prisma.surveyWave.findUnique({ where: { id: waveId }, select: { id: true } });
  if (!wave) return { error: "That wave no longer exists." };
  await prisma.surveyWave.update({
    where: { id: waveId },
    data: empty
      ? { commentary: Prisma.DbNull, commentaryAt: null, commentaryBy: null }
      : { commentary: c, commentaryAt: new Date(), commentaryBy: me.name },
  });
  revalidatePath("/surveys", "layout");
  return { ok: empty ? "Commentary removed." : "Saved. It shows on the report and prints with it." };
}
