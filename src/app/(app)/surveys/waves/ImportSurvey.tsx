"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { btn, Icon, input, label, Notice, Spinner } from "@/components/ui";

type Outcome = {
  mode: "preview" | "import";
  wave: string;
  rows: number;
  added: number;
  updated: number;
  unchanged: number;
  newShops: number;
  repeated: number;
  areas: { area: string; rows: number }[];
  firstVisit: string | null;
  lastVisit: string | null;
  skipped: { line: number; reason: string }[];
  missingColumns: string[];
  ignoredColumns: string[];
  ownWords: { question: string; values: string[] }[];
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export function ImportSurvey({ waves, defaultWave }: { waves: { id: string; name: string }[]; defaultWave?: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setWaveId] = useState(defaultWave ?? waves[0]?.id ?? "");
  // A wave deleted meanwhile drops out of the list; fall back to the newest.
  const waveId = waves.some((w) => w.id === picked) ? picked : (waves[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Outcome | null>(null);

  async function send(mode: "preview" | "import") {
    if (!file) {
      setError("Choose the CSV file first.");
      return;
    }
    setBusy(mode);
    setError(null);
    try {
      const body = new FormData();
      body.set("waveId", waveId);
      body.set("file", file);
      body.set("mode", mode);
      const res = await fetch("/api/surveys/import", { method: "POST", body });
      const json = await res.json().catch(() => ({ error: "The server didn't answer properly. Try again." }));
      if (!res.ok) {
        setError(json.error ?? "The import didn't work. Try again.");
        if (mode === "preview") setResult(null);
      } else {
        setResult(json as Outcome);
        if (mode === "import") router.refresh();
      }
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const done = result?.mode === "import";
  const changes = result ? result.added + result.updated : 0;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="imp-wave">Into wave</label>
          <select
            id="imp-wave"
            value={waveId}
            onChange={(e) => {
              setWaveId(e.target.value);
              setResult(null);
            }}
            className={input}
          >
            {waves.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="imp-file">CSV file</label>
          <input
            id="imp-file"
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setResult(null);
              setError(null);
            }}
            className="block w-full text-sm text-neutral-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3.5 file:py-2.5 file:text-sm file:font-bold file:text-brand-800 hover:file:bg-brand-100"
          />
        </div>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {result && (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-canvas/60 p-3.5 text-sm">
          <div className="font-extrabold text-brand-950">
            {done ? `Imported into ${result.wave}` : `Ready to import into ${result.wave}`}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { n: result.added, t: done ? "shops added" : "shops to add" },
              { n: result.updated, t: done ? "answers replaced" : "answers to replace" },
              { n: result.unchanged, t: "already imported" },
              { n: result.newShops, t: done ? "new shops on record" : "new shops" },
            ].map((s) => (
              <li key={s.t} className="rounded-lg bg-white px-3 py-2 ring-1 ring-neutral-200">
                <div className="text-lg font-extrabold tabular-nums text-brand-950">{s.n}</div>
                <div className="text-[11px] text-neutral-500">{s.t}</div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-neutral-600">
            {result.rows} row{result.rows === 1 ? "" : "s"}
            {result.firstVisit && ` from ${day(result.firstVisit)} to ${day(result.lastVisit)}`}, in{" "}
            {result.areas.map((a) => `${a.area} (${a.rows})`).join(", ")}.
            {result.repeated > 0 && ` ${result.repeated} shop${result.repeated === 1 ? " appears" : "s appear"} more than once; the latest answers are kept.`}
          </p>
          {result.missingColumns.length > 0 && (
            <Notice tone="warn" title="Some questions have no column in this file">
              {result.missingColumns.join("; ")}. Those answers stay empty.
            </Notice>
          )}
          {result.skipped.length > 0 && (
            <Notice tone="warn" title={`${result.skipped.length} row${result.skipped.length === 1 ? "" : "s"} skipped`}>
              {result.skipped.slice(0, 8).map((s) => `line ${s.line}: ${s.reason.toLowerCase()}`).join("; ")}
              {result.skipped.length > 8 ? "; and more" : ""}.
            </Notice>
          )}
          {result.ownWords.length > 0 && (
            <details className="text-xs text-neutral-600">
              <summary className="cursor-pointer font-bold text-brand-700">Answers kept in the reseller&apos;s own words</summary>
              <ul className="mt-2 space-y-1.5">
                {result.ownWords.map((o) => (
                  <li key={o.question}>
                    <b>{o.question}:</b> {o.values.join("; ")}
                  </li>
                ))}
              </ul>
              <p className="mt-2">These count under the nearest standard answer in charts, or under Other.</p>
            </details>
          )}
          {done && (
            <Link href="/surveys" className={btn.ghost}>
              <Icon name="chart" className="h-4 w-4" /> Open the report
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!file || busy !== null} onClick={() => send("preview")} className={btn.secondary}>
          {busy === "preview" ? <Spinner /> : <Icon name="search" className="h-4 w-4" />} Check the file
        </button>
        {result && !done && (
          <button type="button" disabled={busy !== null || changes === 0} onClick={() => send("import")} className={btn.primary}>
            {busy === "import" ? <Spinner /> : <Icon name="upload" className="h-4 w-4" />}
            {changes === 0 ? "Nothing new to import" : `Import ${changes} answer${changes === 1 ? "" : "s"}`}
          </button>
        )}
        {done && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setFile(null);
              if (fileRef.current) fileRef.current.value = "";
            }}
            className={btn.secondary}
          >
            Import another file
          </button>
        )}
      </div>
    </div>
  );
}
