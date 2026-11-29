import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { readSurveyCsv } from "@/lib/survey/csv";
import { importSurveyRows } from "@/lib/survey/data";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Admin: imports a survey CSV (the Google Form export) into a wave.
 * mode=preview reads the file and reports what would happen without saving;
 * mode=import saves it. Importing the same file again adds nothing.
 */
export async function POST(req: NextRequest) {
  const auth = await apiUser("ADMIN");
  if (auth.error) return auth.error;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Choose a CSV file to import." }, { status: 400 });
  }
  const waveId = String(form.get("waveId") ?? "");
  const file = form.get("file");
  const mode = form.get("mode") === "import" ? "import" : "preview";
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a CSV file to import." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "That file is over 5 MB. Split it into smaller files." }, { status: 413 });
  const wave = await prisma.surveyWave.findUnique({ where: { id: waveId } });
  if (!wave) return Response.json({ error: "Pick the wave to import into." }, { status: 400 });

  const text = await file.text();
  if (text.includes("\u0000")) return Response.json({ error: "That isn't a CSV file. In Google Sheets or Excel, save it as CSV first." }, { status: 400 });
  const parsed = readSurveyCsv(text);
  if (parsed.rows.length === 0) {
    return Response.json(
      {
        error: parsed.missingColumns.includes("Shop Name")
          ? "No Shop Name column was found. Is this the survey's Google Form export?"
          : "The file has no rows with a shop name.",
      },
      { status: 400 },
    );
  }

  try {
    const outcome = await importSurveyRows(wave.id, parsed.rows, mode === "preview");
    if (mode === "import") {
      revalidatePath("/surveys", "layout");
      revalidatePath("/shops", "layout");
    }
    return Response.json({
      mode,
      wave: wave.name,
      rows: parsed.rows.length,
      skipped: parsed.skipped,
      missingColumns: parsed.missingColumns,
      ignoredColumns: parsed.ignoredColumns,
      ownWords: parsed.ownWords,
      ...outcome,
    });
  } catch (err) {
    console.error("[survey import] failed:", err);
    return Response.json({ error: "The import stopped part way. Rows saved so far are kept; importing the file again finishes the rest." }, { status: 500 });
  }
}
