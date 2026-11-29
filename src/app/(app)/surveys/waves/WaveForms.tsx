"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { btn, Icon, input, label, Notice, Spinner } from "@/components/ui";
import type { FormState } from "@/app/actions/auth";
import { createWave, deleteWave, setWaveStatus, updateWave } from "./actions";

export type WaveRowData = {
  id: string;
  name: string;
  shortName: string;
  startsOn: string;
  endsOn: string | null;
  status: "OPEN" | "CLOSED";
  responses: number;
  areas: number;
  period: string;
};

function StatusPicker({ defaultValue = "OPEN" }: { defaultValue?: string }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {[
        { v: "OPEN", t: "Open", d: "Field users can answer" },
        { v: "CLOSED", t: "Closed", d: "Report only" },
      ].map((o) => (
        <label key={o.v} className="cursor-pointer rounded-xl border border-neutral-200 p-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
          <input type="radio" name="status" value={o.v} defaultChecked={defaultValue === o.v} className="sr-only" />
          <span className="block text-sm font-extrabold text-brand-950">{o.t}</span>
          <span className="block text-xs text-neutral-500">{o.d}</span>
        </label>
      ))}
    </div>
  );
}

function Fields({ w, idPrefix }: { w?: Partial<WaveRowData>; idPrefix: string }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <label className={label} htmlFor={`${idPrefix}-name`}>Name</label>
          <input id={`${idPrefix}-name`} name="name" defaultValue={w?.name} required placeholder="Wave 3 2026" className={input} />
        </div>
        <div>
          <label className={label} htmlFor={`${idPrefix}-short`}>Short name</label>
          <input id={`${idPrefix}-short`} name="shortName" defaultValue={w?.shortName} placeholder="W3-26" maxLength={12} className={input} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label} htmlFor={`${idPrefix}-start`}>Starts</label>
          <input id={`${idPrefix}-start`} name="startsOn" type="date" defaultValue={w?.startsOn} required className={input} />
        </div>
        <div>
          <label className={label} htmlFor={`${idPrefix}-end`}>Ends</label>
          <input id={`${idPrefix}-end`} name="endsOn" type="date" defaultValue={w?.endsOn ?? ""} className={input} />
        </div>
      </div>
      <StatusPicker defaultValue={w?.status} />
    </>
  );
}

export function NewWaveForm({ suggestion }: { suggestion: { name: string; shortName: string; startsOn: string; endsOn: string } }) {
  const [state, action, pending] = useActionState(createWave, undefined);
  return (
    <form action={action} key={state?.ok} className="space-y-4 p-4 sm:p-5">
      <Fields w={{ ...suggestion, status: "OPEN" }} idPrefix="nw" />
      <p className="text-xs text-neutral-500">The short name labels the wave on charts. Leave it empty to work it out from the name.</p>
      {state?.error && <Notice tone="error">{state.error}</Notice>}
      {state?.ok && <Notice tone="success">{state.ok}</Notice>}
      <button disabled={pending} className={`${btn.primary} w-full`}>
        {pending ? <Spinner /> : <Icon name="plus" className="h-4 w-4" />} Create wave
      </button>
    </form>
  );
}

export function WaveRow({ w }: { w: WaveRowData }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(updateWave, undefined);
  const [busy, start] = useTransition();
  const [result, setResult] = useState<FormState>(undefined);

  const run = (fn: () => Promise<FormState>) =>
    start(async () => {
      setResult(await fn());
      router.refresh();
    });

  return (
    <li>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold ${
            w.status === "OPEN" ? "bg-emerald-50 text-emerald-800" : "bg-neutral-100 text-neutral-500"
          }`}
        >
          {w.shortName}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-extrabold text-brand-950">{w.name}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${w.status === "OPEN" ? "bg-emerald-50 text-emerald-800" : "bg-neutral-100 text-neutral-600"}`}
            >
              {w.status === "OPEN" ? "Open" : "Closed"}
            </span>
          </div>
          <div className="truncate text-xs text-neutral-500">
            {w.period} · {w.responses} shop{w.responses === 1 ? "" : "s"} in {w.areas} area{w.areas === 1 ? "" : "s"}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {w.responses > 0 && (
            <Link href={`/surveys?wave=${w.id}`} className={btn.ghost}>
              <Icon name="chart" className="h-4 w-4" /> Report
            </Link>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => setWaveStatus(w.id, w.status === "OPEN" ? "CLOSED" : "OPEN"))}
            className={btn.ghost}
          >
            {w.status === "OPEN" ? "Close" : "Reopen"}
          </button>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={btn.ghost}>
            <Icon name="edit" className="h-4 w-4" /> Edit
          </button>
        </div>
      </div>
      {result?.error && (
        <div className="px-4 pb-3 sm:px-5">
          <Notice tone="error">{result.error}</Notice>
        </div>
      )}
      {open && (
        <form action={action} className="animate-rise space-y-4 border-t border-neutral-100 bg-canvas/60 px-4 py-4 sm:px-5">
          <input type="hidden" name="id" value={w.id} />
          <Fields w={w} idPrefix={`w-${w.id}`} />
          {state?.error && <Notice tone="error">{state.error}</Notice>}
          {state?.ok && <Notice tone="success">{state.ok}</Notice>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button disabled={pending} className={btn.primary}>
              {pending && <Spinner />} Save changes
            </button>
            <button
              type="button"
              disabled={busy}
              className={btn.danger}
              onClick={() => {
                const msg =
                  w.responses > 0
                    ? `Delete ${w.name} and all ${w.responses} of its survey answers? This can't be undone. Export it first if you may need it.`
                    : `Delete ${w.name}?`;
                if (confirm(msg)) run(() => deleteWave(w.id));
              }}
            >
              {busy ? <Spinner /> : <Icon name="trash" className="h-4 w-4" />} Delete wave
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
