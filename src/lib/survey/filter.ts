import type { Prisma } from "@prisma/client";
import { SURVEY_OPERATORS } from "./questions";
import { VOICE_THEMES } from "./themes";

export type SurveyFilter = {
  wave: string;
  area: string;
  q: string;
  sold: string;
  theme: string;
  voice: boolean;
  mine: boolean;
};

type Params = Record<string, string | string[] | undefined | null>;
const one = (v: Params[string]) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

/** Filters for the survey answers list and its export, from query parameters. */
export function parseSurveyFilter(sp: Params): SurveyFilter {
  const sold = one(sp.sold);
  const theme = one(sp.theme);
  return {
    wave: one(sp.wave).slice(0, 40),
    area: one(sp.area).slice(0, 60),
    q: one(sp.q).slice(0, 100),
    sold: SURVEY_OPERATORS.includes(sold as (typeof SURVEY_OPERATORS)[number]) ? sold : "",
    theme: VOICE_THEMES.some((t) => t.key === theme) ? theme : "",
    voice: one(sp.voice) === "1" || Boolean(theme),
    mine: one(sp.mine) === "1",
  };
}

/** The database part of the filter (themes are matched on the text afterwards). */
export function surveyWhere(f: SurveyFilter, userId: string): Prisma.SurveyResponseWhereInput {
  return {
    ...(f.wave ? { waveId: f.wave } : {}),
    ...(f.area ? { area: { equals: f.area, mode: "insensitive" as const } } : {}),
    ...(f.sold ? { mostSold: f.sold } : {}),
    ...(f.mine ? { submittedById: userId } : {}),
    ...(f.voice ? { OR: [{ voice: { not: null } }, { declineCause: { not: null } }] } : {}),
    ...(f.q
      ? {
          AND: [
            {
              OR: [
                { shop: { name: { contains: f.q, mode: "insensitive" as const } } },
                { shop: { code: { contains: f.q, mode: "insensitive" as const } } },
                { area: { contains: f.q, mode: "insensitive" as const } },
                { voice: { contains: f.q, mode: "insensitive" as const } },
              ],
            },
          ],
        }
      : {}),
  };
}
