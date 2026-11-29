import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getWaves, wavePeriod } from "@/lib/survey/data";
import { shortWaveName } from "@/lib/survey/questions";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { ImportSurvey } from "./ImportSurvey";
import { NewWaveForm, WaveRow } from "./WaveForms";

export const metadata: Metadata = { title: "Survey waves" };
export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The wave the calendar is in now: three a year (Jan to Apr, May to Aug, Sep to Dec). */
function currentWave() {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const year = now.getUTCFullYear();
  const n = Math.floor(now.getUTCMonth() / 4) + 1;
  const name = `Wave ${n} ${year}`;
  return {
    name,
    shortName: shortWaveName(name),
    startsOn: iso(new Date(Date.UTC(year, (n - 1) * 4, 1))),
    endsOn: iso(new Date(Date.UTC(year, n * 4, 0))),
  };
}

export default async function WavesPage() {
  await requireAdmin();
  const waves = await getWaves();
  const suggestion = currentWave();
  const taken = waves.some((w) => w.name.toLowerCase() === suggestion.name.toLowerCase());
  const newest = [...waves].reverse();

  return (
    <div>
      <PageHeader
        back={{ href: "/surveys", label: "Reseller survey" }}
        title="Survey waves"
        subtitle="A wave is one round of reseller visits. Field users answer in open waves; the report compares each wave with the ones before it."
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] [&>*]:min-w-0">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Waves" subtitle={`${waves.length} wave${waves.length === 1 ? "" : "s"}, newest first.`} />
            {waves.length === 0 ? (
              <EmptyState icon="calendar" title="No waves yet">
                Create the current wave to start collecting answers, or create an earlier one and import its CSV.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {newest.map((w) => (
                  <WaveRow
                    key={w.id}
                    w={{
                      id: w.id,
                      name: w.name,
                      shortName: w.shortName,
                      startsOn: iso(w.startsOn),
                      endsOn: w.endsOn ? iso(w.endsOn) : null,
                      status: w.status,
                      responses: w.responses,
                      areas: w.areas,
                      period: wavePeriod(w),
                    }}
                  />
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div id="import" className="scroll-mt-24" />
            <CardHeader
              title="Import answers from a CSV"
              subtitle="The Google Form export of a wave (File, Download, CSV). Rows are matched to shops by name and area; importing the same file twice adds nothing."
            />
            {waves.length === 0 ? (
              <p className="p-4 text-sm text-neutral-500 sm:p-5">Create the wave first, then import into it.</p>
            ) : (
              <ImportSurvey waves={newest.map((w) => ({ id: w.id, name: w.name }))} />
            )}
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title="New wave" subtitle={taken ? "The current wave exists already; adjust the name and dates for another one." : "Filled in for the current four-month wave."} />
          <NewWaveForm suggestion={taken ? { name: "", shortName: "", startsOn: suggestion.startsOn, endsOn: suggestion.endsOn } : suggestion} />
        </Card>
      </div>
    </div>
  );
}
