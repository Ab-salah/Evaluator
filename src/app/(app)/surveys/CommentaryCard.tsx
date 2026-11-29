"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { btn, Card, CardHeader, Icon, input, label, Notice, Spinner } from "@/components/ui";
import { draftCommentary, saveCommentary } from "./commentary-actions";

type Commentary = { observations: string[]; actions: string[] };

const toText = (list: string[]) => list.join("\n");
const toList = (text: string) =>
  text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * "Observations and priority actions" for a wave, like the closing page of
 * the wave deck. Admins draft it (AI or rules), edit it and save it; it
 * prints with the report.
 */
export function CommentaryCard({
  waveId,
  waveName,
  initial,
  meta,
  canEdit,
  draftLabel,
}: {
  waveId: string;
  waveName: string;
  initial: Commentary | null;
  /** "Noor Hassan, 29 Nov 2026" */
  meta: string | null;
  canEdit: boolean;
  /** Button text for drafting, e.g. "Draft with AI". */
  draftLabel: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [obs, setObs] = useState(toText(initial?.observations ?? []));
  const [acts, setActs] = useState(toText(initial?.actions ?? []));
  const [note, setNote] = useState<{ tone: "info" | "error" | "success"; text: string } | null>(null);
  const [drafting, startDraft] = useTransition();
  const [saving, startSave] = useTransition();

  if (!initial && !editing && !canEdit) return null;

  function draft() {
    if ((obs.trim() || acts.trim()) && !confirm("Replace what's in the boxes with a new draft?")) return;
    setNote(null);
    startDraft(async () => {
      try {
        const r = await draftCommentary(waveId);
        if (r.error) setNote({ tone: "error", text: r.error });
        else if (r.draft) {
          setObs(toText(r.draft.observations));
          setActs(toText(r.draft.actions));
          setEditing(true);
          if (r.note) setNote({ tone: "info", text: r.note });
        }
      } catch {
        setNote({ tone: "error", text: "Couldn't reach the server. Try again." });
      }
    });
  }

  function save() {
    setNote(null);
    startSave(async () => {
      try {
        const r = await saveCommentary(waveId, { observations: toList(obs), actions: toList(acts) });
        if (r.error) setNote({ tone: "error", text: r.error });
        else {
          setEditing(false);
          setNote(r.ok ? { tone: "success", text: r.ok } : null);
          router.refresh();
        }
      } catch {
        setNote({ tone: "error", text: "Couldn't reach the server. Your text is still in the boxes; try again." });
      }
    });
  }

  const notice = note && (
    <div className="print:hidden">
      <Notice tone={note.tone}>{note.text}</Notice>
    </div>
  );

  if (editing) {
    return (
      <Card className="print:hidden">
        <CardHeader title="Observations and priority actions" subtitle={`For ${waveName}. One point per line; they print with the report.`} />
        <div className="space-y-4 p-4 sm:p-5">
          {notice}
          <div>
            <label className={label} htmlFor="c-obs">
              Observations
            </label>
            <textarea id="c-obs" value={obs} onChange={(e) => setObs(e.target.value)} rows={6} className={input} placeholder="What the numbers and comments show this wave" />
          </div>
          <div>
            <label className={label} htmlFor="c-acts">
              Priority actions
            </label>
            <textarea id="c-acts" value={acts} onChange={(e) => setActs(e.target.value)} rows={5} className={input} placeholder="What the team should do about it, most urgent first" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={saving || drafting} onClick={save} className={btn.primary}>
              {saving ? <Spinner /> : <Icon name="check-circle" className="h-4 w-4" />} Save
            </button>
            <button type="button" disabled={saving || drafting} onClick={draft} className={btn.secondary}>
              {drafting ? <Spinner /> : <Icon name="sparkles" className="h-4 w-4" />} {drafting ? "Drafting…" : draftLabel}
            </button>
            <button
              type="button"
              disabled={saving || drafting}
              onClick={() => {
                setEditing(false);
                setNote(null);
                setObs(toText(initial?.observations ?? []));
                setActs(toText(initial?.actions ?? []));
              }}
              className={btn.ghost}
            >
              Cancel
            </button>
          </div>
        </div>
      </Card>
    );
  }

  if (!initial) {
    return (
      <Card className="print:hidden">
        <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-800">
            <Icon name="sparkles" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-brand-950">Observations and priority actions</div>
            <p className="text-xs text-neutral-500">Add the team&apos;s write-up of {waveName}. It shows here and prints with the report.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={drafting} onClick={draft} className={btn.primary}>
              {drafting ? <Spinner /> : <Icon name="sparkles" className="h-4 w-4" />} {drafting ? "Drafting…" : draftLabel}
            </button>
            <button type="button" onClick={() => setEditing(true)} className={btn.secondary}>
              Write it myself
            </button>
          </div>
        </div>
        {note && <div className="px-4 pb-4 sm:px-5">{notice}</div>}
      </Card>
    );
  }

  return (
    <Card className="break-inside-avoid">
      <CardHeader
        title="Observations and priority actions"
        subtitle={meta ? `Written by ${meta}.` : undefined}
        action={
          canEdit ? (
            <button type="button" onClick={() => setEditing(true)} className={`${btn.ghost} print:hidden`}>
              <Icon name="edit" className="h-4 w-4" /> Edit
            </button>
          ) : undefined
        }
      />
      {note && <div className="px-4 pt-4 sm:px-5">{notice}</div>}
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-brand-700">Observations</h3>
          <ul className="space-y-2 text-sm text-brand-950">
            {initial.observations.map((o, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zain-teal" />
                <span>{o}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-brand-700">Priority actions</h3>
          <ol className="space-y-2 text-sm text-brand-950">
            {initial.actions.map((a, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[10px] font-extrabold text-white">{i + 1}</span>
                <span>{a}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  );
}
