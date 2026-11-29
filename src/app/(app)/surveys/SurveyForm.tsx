"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { saveSurvey, type SurveyFormState } from "./actions";
import {
  asksHelpSellMore,
  BRANDING,
  COVERAGE,
  DECLINE_PICKS,
  HELP_SELL_MORE,
  isHelpCode,
  isReasonCode,
  missingAnswers,
  MOST_SOLD_REASONS,
  RATINGS,
  requiredAnswers,
  SIGN_BOARDS,
  SURVEY_OPERATORS,
  todayInBahrain,
  WANTS_SIGN,
  type OperatorAnswer,
  type Option,
  type SurveyAnswers,
} from "@/lib/survey/questions";
import { btn, Card, Icon, input, Notice, Spinner } from "@/components/ui";

export type WaveChoice = { id: string; name: string; status: "OPEN" | "CLOSED" };

/** Saves, but a dropped connection comes back as a message instead of an error page, so nothing typed is lost. */
async function saveOrKeep(prev: SurveyFormState, input: SurveyAnswers): Promise<SurveyFormState> {
  try {
    return await saveSurvey(prev, input);
  } catch (err) {
    if (err instanceof TypeError || /network|failed to fetch|fetch failed|load failed/i.test(String((err as Error)?.message ?? ""))) {
      return { error: "Couldn't reach the server. Your answers are kept on this device; tap Save again when you have signal." };
    }
    throw err;
  }
}

type Draft = { answers: SurveyAnswers; savedAt: number };

function readDraft(key: string): Draft | null {
  try {
    const raw = localStorage.getItem(key);
    const d = raw ? (JSON.parse(raw) as Draft) : null;
    return d?.answers?.operators ? d : null;
  } catch {
    return null;
  }
}

function sinceText(at: number) {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

type Tone = "brand" | "good" | "fair" | "bad" | "muted";
const ON: Record<Tone, string> = {
  brand: "border-brand-700 bg-brand-700 text-white",
  good: "border-emerald-600 bg-emerald-600 text-white",
  fair: "border-amber-400 bg-amber-300 text-brand-950",
  bad: "border-red-600 bg-red-600 text-white",
  muted: "border-neutral-500 bg-neutral-500 text-white",
};
const RATING_TONE: Record<string, Tone> = { GOOD: "good", FAIR: "fair", BAD: "bad", NOT_AVAILABLE: "muted" };

const keyOf = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function Choice({
  name,
  options,
  value,
  onChange,
  cols,
  tone,
  color,
  labelledBy,
}: {
  labelledBy?: string;
  name: string;
  options: Option[];
  value: string | null;
  onChange: (code: string) => void;
  cols?: string;
  tone?: (code: string) => Tone;
  color?: (code: string) => string | undefined;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={`grid gap-1.5 ${cols ?? ""}`} style={cols ? undefined : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = value === o.code;
        const c = color?.(o.code);
        return (
          <label
            key={o.code}
            className={`flex min-h-11 cursor-pointer select-none items-center justify-center rounded-xl border px-2 py-1.5 text-center text-[13px] font-bold leading-tight transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-300 ${
              on ? ON[tone?.(o.code) ?? "brand"] : "border-neutral-200 bg-white text-brand-900 hover:border-brand-200 hover:bg-brand-50"
            }`}
            style={on && c ? { background: c, borderColor: c, color: "#fff" } : undefined}
          >
            <input type="radio" name={name} value={o.code} checked={on} onChange={() => onChange(o.code)} className="sr-only" />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

function Q({ id, title, hint, flagged, children }: { id: string; title: React.ReactNode; hint?: React.ReactNode; flagged: boolean; children: React.ReactNode }) {
  return (
    <div id={`q-${id}`} className={`-mx-2 scroll-mt-28 rounded-xl px-2 py-2 transition ${flagged ? "bg-red-50 ring-2 ring-red-300" : ""}`}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 id={`q-${id}-title`} className="text-sm font-extrabold text-brand-950">
          {title}
        </h3>
        {flagged && <span className="shrink-0 text-[11px] font-bold text-red-700">Needs an answer</span>}
      </div>
      {hint && <p className="-mt-1.5 mb-2 text-xs text-neutral-500">{hint}</p>}
      {children}
    </div>
  );
}

function Section({ n, title, children, subtitle }: { n: number; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-700">{n}</span>
        <div className="min-w-0">
          <h2 className="font-extrabold text-brand-950">{title}</h2>
          {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </Card>
  );
}

function OperatorName({ op, color }: { op: string; color: string }) {
  return (
    <span className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {op}
    </span>
  );
}

export function SurveyForm({
  initial,
  waves,
  areas,
  shops,
  answered,
  homeBrand,
  colors,
  cancelHref,
  toVisit = [],
  draft = null,
}: {
  initial: SurveyAnswers;
  waves: WaveChoice[];
  areas: string[];
  /** Known shops, for name suggestions. */
  shops: { name: string; area: string | null }[];
  /** Shops already answered per wave ("name|area"), to warn before answering one twice. */
  answered: { waveId: string; key: string; id: string }[];
  homeBrand: string;
  colors: Record<string, string>;
  cancelHref: string;
  /** Per wave: shops from the previous wave not surveyed again yet. */
  toVisit?: { waveId: string; shops: { name: string; area: string }[] }[];
  /** New surveys only: where unsaved answers are kept on this device, and whether a save just went through. */
  draft?: { key: string; clear: boolean } | null;
}) {
  const [a, setA] = useState<SurveyAnswers>(initial);
  const [shown, setShown] = useState<string[]>([]);
  const [state, submit, pending] = useActionState<SurveyFormState, SurveyAnswers>(saveOrKeep, undefined);
  const [restore, setRestore] = useState<Draft | null>(null);
  const [reasonOther, setReasonOther] = useState(Boolean(initial.mostSoldReason && !isReasonCode(initial.mostSoldReason)));
  const [helpOther, setHelpOther] = useState(Boolean(initial.helpSellMore && !isHelpCode(initial.helpSellMore)));
  const [customArea, setCustomArea] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);
  const helpRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof SurveyAnswers>(k: K, v: SurveyAnswers[K]) => setA((p) => ({ ...p, [k]: v }));
  const setOp = (op: string, patch: Partial<OperatorAnswer>) =>
    setA((p) => ({ ...p, operators: { ...p.operators, [op]: { ...p.operators[op], ...patch } } }));

  const missingNow = missingAnswers(a);
  const required = requiredAnswers(a);
  const flagged = new Set([...shown, ...(state?.missing ?? [])].filter((k) => missingNow.includes(k)));
  const color = (op: string) => colors[op] ?? "#8a93b3";
  const sold = SURVEY_OPERATORS.filter((op) => a.operators[op]?.sim);
  const [today] = useState(todayInBahrain);

  const areaChips = useMemo(() => {
    const list = areas.slice(0, 10);
    if (a.area.trim() && !list.some((x) => keyOf(x) === keyOf(a.area))) list.unshift(a.area.trim());
    return list;
  }, [areas, a.area]);

  const suggestions = useMemo(() => {
    const here = shops.filter((s) => s.area && keyOf(s.area) === keyOf(a.area));
    const rest = shops.filter((s) => !s.area || keyOf(s.area) !== keyOf(a.area));
    return [...new Set([...here, ...rest].map((s) => s.name))].slice(0, 400);
  }, [shops, a.area]);

  // Unsaved answers stay on this device until saved: offered back after a
  // refresh, a dropped connection or a tap away. Cleared once a save goes through.
  const draftKey = draft?.key ?? null;
  const clearDraft = draft?.clear ?? false;
  useEffect(() => {
    if (!draftKey) return;
    const t = setTimeout(() => {
      try {
        if (clearDraft) localStorage.removeItem(draftKey);
        else {
          const d = readDraft(draftKey);
          if (d && (d.answers.shopName.trim() || d.answers.signBoard || d.answers.voice.trim())) setRestore(d);
        }
      } catch {
        // No storage (private browsing): drafts just aren't kept.
      }
    }, 0);
    return () => clearTimeout(t);
  }, [draftKey, clearDraft]);
  useEffect(() => {
    if (!draftKey || a === initial) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ answers: a, savedAt: Date.now() } satisfies Draft));
    } catch {
      // Storage full or blocked: the form still works.
    }
  }, [a, draftKey, initial]);

  function restoreDraft(d: Draft) {
    const answers = { ...d.answers, id: undefined, waveId: waves.some((w) => w.id === d.answers.waveId) ? d.answers.waveId : a.waveId };
    setA(answers);
    setReasonOther(Boolean(answers.mostSoldReason && !isReasonCode(answers.mostSoldReason)));
    setHelpOther(Boolean(answers.helpSellMore && !isHelpCode(answers.helpSellMore)));
    setCustomArea(Boolean(answers.area && !areas.some((x) => keyOf(x) === keyOf(answers.area))));
    setRestore(null);
  }

  const visitList = (toVisit.find((t) => t.waveId === a.waveId)?.shops ?? []).filter(
    (s) => a.area.trim() && keyOf(s.area) === keyOf(a.area) && !answered.some((x) => x.waveId === a.waveId && x.key === `${keyOf(s.name)}|${keyOf(s.area)}`),
  );

  const duplicate = answered.find((x) => x.waveId === a.waveId && x.key === `${keyOf(a.shopName)}|${keyOf(a.area)}` && x.id !== a.id);
  const wave = waves.find((w) => w.id === a.waveId);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (missingNow.length > 0) {
      setShown(missingNow);
      document.getElementById(`q-${missingNow[0]}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    startTransition(() => submit(a));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {restore && (
        <Notice
          tone="info"
          title={`Unsaved answers${restore.answers.shopName.trim() ? ` for ${restore.answers.shopName.trim()}` : ""}`}
          action={
            <div className="flex gap-1">
              <button type="button" onClick={() => restoreDraft(restore)} className={btn.ghost}>
                Restore
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    if (draftKey) localStorage.removeItem(draftKey);
                  } catch {}
                  setRestore(null);
                }}
                className={btn.ghost}
              >
                Discard
              </button>
            </div>
          }
        >
          Started {sinceText(restore.savedAt)} on this device and not saved.
        </Notice>
      )}
      <Section n={1} title="Visit" subtitle="Kept for the next shop, so you set it once per area.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Q id="waveId" title="Survey wave" flagged={flagged.has("waveId")}>
            <select value={a.waveId} onChange={(e) => set("waveId", e.target.value)} className={input} aria-label="Survey wave">
              {!a.waveId && <option value="">Pick a wave</option>}
              {waves.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.status === "CLOSED" ? " (closed)" : ""}
                </option>
              ))}
            </select>
          </Q>
          <Q id="visitedOn" title="Visit date" flagged={flagged.has("visitedOn")}>
            <input type="date" value={a.visitedOn} max={today} onChange={(e) => set("visitedOn", e.target.value)} className={input} aria-label="Visit date" />
          </Q>
        </div>
        <Q id="area" title="Area" flagged={flagged.has("area")}>
          <div className="flex flex-wrap gap-1.5">
            {areaChips.map((x) => {
              const on = keyOf(x) === keyOf(a.area) && !customArea;
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setCustomArea(false);
                    set("area", x);
                  }}
                  className={`min-h-10 rounded-full border px-3.5 text-[13px] font-bold transition ${
                    on ? "border-brand-700 bg-brand-700 text-white" : "border-neutral-200 bg-white text-brand-900 hover:bg-brand-50"
                  }`}
                >
                  {x}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={customArea}
              onClick={() => {
                setCustomArea(true);
                set("area", "");
              }}
              className={`min-h-10 rounded-full border border-dashed px-3.5 text-[13px] font-bold transition ${
                customArea ? "border-brand-700 bg-brand-50 text-brand-800" : "border-neutral-300 text-neutral-600 hover:bg-brand-50"
              }`}
            >
              <Icon name="plus" className="mr-1 inline h-3.5 w-3.5" />
              Other area
            </button>
          </div>
          {customArea && (
            <input autoFocus value={a.area} onChange={(e) => set("area", e.target.value)} placeholder="Type the area name" className={`${input} mt-2`} aria-label="Area name" />
          )}
        </Q>
      </Section>

      <Section n={2} title="Shop">
        <Q id="shopName" title="Shop name" hint="As written on the sign. Suggestions show shops already on record." flagged={flagged.has("shopName")}>
          <input
            value={a.shopName}
            onChange={(e) => set("shopName", e.target.value)}
            list="survey-shops"
            autoComplete="off"
            placeholder="e.g. Al Noor Mobile"
            className={input}
            aria-label="Shop name"
          />
          {visitList.length > 0 && (
            <div className="mt-2.5">
              <div className="mb-1.5 text-xs font-bold text-neutral-500">
                Not surveyed yet this wave in {a.area.trim()} (tap to fill in)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visitList.slice(0, 12).map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => set("shopName", s.name)}
                    aria-pressed={keyOf(a.shopName) === keyOf(s.name)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-bold transition ${
                      keyOf(a.shopName) === keyOf(s.name) ? "border-brand-700 bg-brand-700 text-white" : "border-neutral-200 bg-white text-brand-900 hover:bg-brand-50"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
                {visitList.length > 12 && (
                  <Link
                    href={`/surveys/progress?wave=${a.waveId}&area=${encodeURIComponent(a.area.trim())}`}
                    className="inline-flex min-h-9 items-center rounded-full px-3 text-xs font-bold text-brand-700 hover:underline"
                  >
                    and {visitList.length - 12} more
                  </Link>
                )}
              </div>
            </div>
          )}
          <datalist id="survey-shops">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {duplicate && (
            <div className="mt-2">
              <Notice
                tone="warn"
                title={`Already surveyed in ${wave?.name ?? "this wave"}`}
                action={
                  <Link href={`/surveys/${duplicate.id}`} className={btn.ghost}>
                    View
                  </Link>
                }
              >
                Saving replaces the earlier answers for this shop.
              </Notice>
            </div>
          )}
        </Q>
      </Section>

      <Section n={3} title="Branding and sign board" subtitle="Full means full shop branding; generic means posters or stickers only.">
        {SURVEY_OPERATORS.map((op) => (
          <Q key={op} id={`branding.${op}`} title={<OperatorName op={op} color={color(op)} />} flagged={flagged.has(`branding.${op}`)}>
            <Choice name={`branding-${op}`} labelledBy={`q-branding.${op}-title`} options={BRANDING} value={a.operators[op].branding} onChange={(v) => setOp(op, { branding: v })} />
          </Q>
        ))}
        <Q id="signBoard" title="Sign board over the shop" flagged={flagged.has("signBoard")}>
          <Choice
            name="signBoard"
            labelledBy="q-signBoard-title"
            options={SIGN_BOARDS}
            value={a.signBoard}
            onChange={(v) => set("signBoard", v)}
            cols="grid-cols-2 sm:grid-cols-4"
            color={(code) => (SURVEY_OPERATORS.includes(code as (typeof SURVEY_OPERATORS)[number]) ? color(code) : undefined)}
          />
        </Q>
      </Section>

      <Section n={4} title="SIMs and registration devices">
        <Q id="sims" title="SIMs available" hint="Tap every operator whose SIMs the shop sells." flagged={false}>
          <div className="grid grid-cols-3 gap-1.5">
            {SURVEY_OPERATORS.map((op) => {
              const on = a.operators[op].sim;
              return (
                <label
                  key={op}
                  className={`flex min-h-11 cursor-pointer select-none items-center justify-center gap-1.5 rounded-xl border px-2 text-[13px] font-bold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-300 ${
                    on ? "text-white" : "border-neutral-200 bg-white text-brand-900 hover:bg-brand-50"
                  }`}
                  style={on ? { background: color(op), borderColor: color(op) } : undefined}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setA((p) => ({
                        ...p,
                        mostSold: on && p.mostSold === op ? null : p.mostSold,
                        mostSoldReason: on && p.mostSold === op ? null : p.mostSoldReason,
                        operators: { ...p.operators, [op]: { ...p.operators[op], sim: !on, mrs: on ? null : p.operators[op].mrs } },
                      }))
                    }
                    className="sr-only"
                  />
                  {on && <Icon name="check-circle" className="h-4 w-4" />}
                  {op}
                </label>
              );
            })}
          </div>
        </Q>
        {sold.length === 0 ? (
          <p className="rounded-xl bg-canvas px-3 py-2.5 text-xs text-neutral-500">Pick the SIMs sold here to rate each operator&apos;s registration device.</p>
        ) : (
          sold.map((op) => (
            <Q
              key={op}
              id={`mrs.${op}`}
              title={
                <span className="flex items-center gap-1.5">
                  <OperatorName op={op} color={color(op)} />
                  <span className="font-bold text-neutral-500">registration device (MRS)</span>
                </span>
              }
              flagged={flagged.has(`mrs.${op}`)}
            >
              <Choice name={`mrs-${op}`} labelledBy={`q-mrs.${op}-title`} options={RATINGS} value={a.operators[op].mrs} onChange={(v) => setOp(op, { mrs: v })} tone={(c) => RATING_TONE[c]} />
            </Q>
          ))
        )}
      </Section>

      <Section n={5} title="Sales">
        <Q id="mostSold" title="Most sold connection" flagged={flagged.has("mostSold")} hint={sold.length === 0 ? "Pick the SIMs sold here first." : undefined}>
          <Choice
            name="mostSold"
            labelledBy="q-mostSold-title"
            options={(sold.length ? sold : [...SURVEY_OPERATORS]).map((op) => ({ code: op, label: op }))}
            value={a.mostSold}
            onChange={(v) => set("mostSold", v)}
            color={color}
          />
        </Q>
        {a.mostSold && (
          <Q id="mostSoldReason" title={`Why ${a.mostSold} sells most`} flagged={flagged.has("mostSoldReason")}>
            <Choice
              name="mostSoldReason"
              labelledBy="q-mostSoldReason-title"
              options={[...MOST_SOLD_REASONS, { code: "__other", label: "Other" }]}
              value={reasonOther ? "__other" : a.mostSoldReason}
              onChange={(v) => {
                if (v === "__other") {
                  setReasonOther(true);
                  set("mostSoldReason", "");
                  setTimeout(() => reasonRef.current?.focus(), 0);
                } else {
                  setReasonOther(false);
                  set("mostSoldReason", v);
                }
              }}
              cols="grid-cols-2 sm:grid-cols-4"
            />
            {reasonOther && (
              <input
                ref={reasonRef}
                value={a.mostSoldReason ?? ""}
                onChange={(e) => set("mostSoldReason", e.target.value)}
                placeholder="The reseller's reason, in their words"
                className={`${input} mt-2`}
                maxLength={200}
                aria-label="Other reason"
              />
            )}
          </Q>
        )}
      </Section>

      <Section n={6} title="Network coverage in this area" subtitle="How the reseller rates each operator. Not available if it isn't sold here.">
        {SURVEY_OPERATORS.map((op) => (
          <Q key={op} id={`coverage.${op}`} title={<OperatorName op={op} color={color(op)} />} flagged={flagged.has(`coverage.${op}`)}>
            <Choice name={`coverage-${op}`} labelledBy={`q-coverage.${op}-title`} options={COVERAGE} value={a.operators[op].coverage} onChange={(v) => setOp(op, { coverage: v })} tone={(c) => RATING_TONE[c]} />
          </Q>
        ))}
      </Section>

      <Section n={7} title={homeBrand}>
        <Q id="wantsHomeSign" title={`Would they like a ${homeBrand} sign board in future?`} flagged={flagged.has("wantsHomeSign")}>
          <Choice
            name="wantsHomeSign"
            labelledBy="q-wantsHomeSign-title"
            options={WANTS_SIGN}
            value={a.wantsHomeSign}
            onChange={(v) => set("wantsHomeSign", v)}
            tone={(c) => (c === "YES" ? "good" : c === "NO" ? "bad" : "muted")}
          />
        </Q>
        {asksHelpSellMore(a, homeBrand) && (
          <Q id="helpSellMore" title={`What would help them sell ${homeBrand} more?`} hint={`Asked because ${homeBrand} is sold here but ${a.mostSold} sells most.`} flagged={false}>
            <Choice
              name="helpSellMore"
              labelledBy="q-helpSellMore-title"
              options={[...HELP_SELL_MORE, { code: "__other", label: "Other" }]}
              value={helpOther ? "__other" : a.helpSellMore}
              onChange={(v) => {
                if (v === "__other") {
                  setHelpOther(true);
                  set("helpSellMore", "");
                  setTimeout(() => helpRef.current?.focus(), 0);
                } else {
                  setHelpOther(false);
                  set("helpSellMore", v);
                }
              }}
              cols="grid-cols-2 sm:grid-cols-3"
            />
            {helpOther && (
              <input
                ref={helpRef}
                value={a.helpSellMore ?? ""}
                onChange={(e) => set("helpSellMore", e.target.value)}
                placeholder="What they said would help"
                className={`${input} mt-2`}
                maxLength={200}
                aria-label="Other answer"
              />
            )}
          </Q>
        )}
        <Q id="declineCause" title="Cause of any decline in sales" hint="Optional. Tap a quick pick or write it in." flagged={false}>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {DECLINE_PICKS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  if (a.declineCause.toLowerCase().includes(p.toLowerCase())) return;
                  set("declineCause", a.declineCause.trim() ? `${a.declineCause.trim()}; ${p}` : p);
                }}
                className="min-h-9 rounded-full border border-neutral-200 bg-white px-3 text-xs font-bold text-brand-900 hover:bg-brand-50"
              >
                + {p}
              </button>
            ))}
          </div>
          <textarea
            value={a.declineCause}
            onChange={(e) => set("declineCause", e.target.value)}
            rows={2}
            maxLength={2000}
            className={input}
            placeholder="Leave empty if sales are fine"
            aria-label="Cause of decline in sales"
          />
        </Q>
      </Section>

      <Section n={8} title="Voice of reseller" subtitle="Anything the reseller wants passed on: requests, complaints, what rivals do.">
        <textarea
          value={a.voice}
          onChange={(e) => set("voice", e.target.value)}
          rows={4}
          maxLength={2000}
          className={input}
          placeholder="e.g. Asked again for a Zain registration device; the old one keeps freezing."
          aria-label="Voice of reseller"
        />
      </Section>

      <div className="sticky bottom-[calc(76px_+_env(safe-area-inset-bottom))] z-20 lg:bottom-4">
        <Card className="flex flex-wrap items-center gap-3 p-3 shadow-lg shadow-brand-900/10">
          <div className="min-w-0 flex-1">
            <div className="whitespace-nowrap text-xs font-bold text-neutral-500">
              {required.length - missingNow.length}/{required.length} answered
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
              <div className="h-full rounded-full bg-zain-teal transition-all" style={{ width: `${((required.length - missingNow.length) / required.length) * 100}%` }} />
            </div>
          </div>
          <Link href={cancelHref} className={btn.secondary}>
            Cancel
          </Link>
          <button disabled={pending} className={btn.primary}>
            {pending ? <Spinner /> : <Icon name="check-circle" className="h-4 w-4" />}
            {a.id ? "Save changes" : "Save and next shop"}
          </button>
        </Card>
        {state?.error && !pending && (
          <div className="mt-2">
            <Notice tone="error">{state.error}</Notice>
          </div>
        )}
      </div>
    </form>
  );
}
