"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dropEmptyShops } from "@/lib/survey/data";
import { shortWaveName } from "@/lib/survey/questions";
import type { FormState } from "@/app/actions/auth";

async function admin() {
  const me = await getCurrentUser();
  if (!me || me.role !== "ADMIN") throw new Error("Only admins can manage survey waves.");
  return me;
}

const day = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : null;
};

function readWave(form: FormData) {
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const shortName = String(form.get("shortName") ?? "").trim().slice(0, 12) || shortWaveName(name);
  const startsOn = day(form.get("startsOn"));
  const endsOn = day(form.get("endsOn"));
  const status = form.get("status") === "CLOSED" ? ("CLOSED" as const) : ("OPEN" as const);
  if (!name) return { error: "Give the wave a name, for example Wave 3 2026." };
  if (!startsOn) return { error: "Enter the date the wave starts." };
  if (endsOn && endsOn < startsOn) return { error: "The end date is before the start date." };
  return { data: { name, shortName, startsOn, endsOn, status } };
}

function refresh() {
  revalidatePath("/surveys", "layout");
}

export async function createWave(_prev: FormState, form: FormData): Promise<FormState> {
  await admin();
  const w = readWave(form);
  if ("error" in w) return { error: w.error };
  if (await prisma.surveyWave.findUnique({ where: { name: w.data.name } })) return { error: `There is already a wave called ${w.data.name}.` };
  await prisma.surveyWave.create({ data: w.data });
  refresh();
  return { ok: `${w.data.name} is set up${w.data.status === "OPEN" ? " and open for answers" : ""}.` };
}

export async function updateWave(_prev: FormState, form: FormData): Promise<FormState> {
  await admin();
  const id = String(form.get("id") ?? "");
  const w = readWave(form);
  if ("error" in w) return { error: w.error };
  const clash = await prisma.surveyWave.findUnique({ where: { name: w.data.name } });
  if (clash && clash.id !== id) return { error: `There is already a wave called ${w.data.name}.` };
  await prisma.surveyWave.update({ where: { id }, data: w.data });
  refresh();
  return { ok: "Saved." };
}

export async function setWaveStatus(id: string, status: "OPEN" | "CLOSED"): Promise<FormState> {
  await admin();
  await prisma.surveyWave.update({ where: { id }, data: { status } });
  refresh();
  return { ok: status === "OPEN" ? "Wave reopened." : "Wave closed." };
}

/** Deletes a wave with all its answers. Shops left with no audits and no answers go too. */
export async function deleteWave(id: string): Promise<FormState> {
  await admin();
  const wave = await prisma.surveyWave.findUnique({ where: { id }, include: { _count: { select: { responses: true } } } });
  if (!wave) return { error: "Already deleted." };
  const shops = await prisma.surveyResponse.findMany({ where: { waveId: id }, select: { shopId: true } });
  await prisma.surveyWave.delete({ where: { id } });
  await dropEmptyShops(shops.map((s) => s.shopId));
  refresh();
  revalidatePath("/shops", "layout");
  return { ok: `${wave.name} and its ${wave._count.responses} answers were deleted.` };
}
