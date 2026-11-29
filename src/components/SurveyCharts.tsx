import Link from "next/link";
import { Card } from "./ui";

// Small, dependency-free charts for the survey report. Server-rendered HTML,
// so they print well and need no JavaScript. Every chart has a legend and a
// "Show the numbers" table with the same figures.

export type Segment = { key: string; label: string; color: string };
type Counts = Record<string, number>;

/** Dark text on light fills, white on dark ones. */
function inkFor(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#1a1438" : "#ffffff";
}

export function Legend({ items }: { items: Segment[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-brand-900" aria-label="Legend">
      {items.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

export type StackRow = { label: string; counts: Counts };
export type StackGroup = { title?: React.ReactNode; rows: StackRow[] };

/**
 * 100% stacked bars: each row splits its answers into the segments, with
 * the share written inside when it fits. The figure at the end is how many
 * shops answered.
 */
export function StackedBars({
  segments,
  groups,
  caption,
  unit = "shops",
}: {
  segments: Segment[];
  groups: StackGroup[];
  caption: string;
  unit?: string;
}) {
  const rows = groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.title })));
  return (
    <figure aria-label={caption} className="min-w-0">
      <Legend items={segments} />
      <div className="space-y-3">
        {groups.map((g, gi) => (
          <div key={gi} className="space-y-1.5">
            {g.title && <div className="text-xs font-extrabold text-brand-950">{g.title}</div>}
            {g.rows.map((r) => {
              const n = segments.reduce((sum, s) => sum + (r.counts[s.key] ?? 0), 0);
              return (
                <div key={r.label} className="flex items-center gap-2">
                  <div className="w-14 shrink-0 truncate text-[11px] font-bold text-neutral-500" title={r.label}>
                    {r.label}
                  </div>
                  <div className="flex h-6 min-w-0 flex-1 gap-[2px] overflow-hidden rounded-md bg-neutral-100">
                    {n === 0 ? (
                      <span className="px-2 text-[11px] leading-6 text-neutral-400">No answers</span>
                    ) : (
                      segments.map((s) => {
                        const v = r.counts[s.key] ?? 0;
                        if (!v) return null;
                        const p = (v / n) * 100;
                        return (
                          <div
                            key={s.key}
                            title={`${s.label}: ${Math.round(p)}% (${v} ${unit})`}
                            className="flex h-full items-center justify-center overflow-hidden whitespace-nowrap text-[11px] font-bold tabular-nums"
                            style={{ width: `${p}%`, background: s.color, color: inkFor(s.color) }}
                          >
                            {p >= 9 ? `${Math.round(p)}%` : ""}
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="w-8 shrink-0 text-right text-[11px] tabular-nums text-neutral-400" title={`${n} ${unit} answered`}>
                    {n}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <NumbersTable
        head={["", ...segments.map((s) => s.label), "Answered"]}
        rows={rows.map((r) => {
          const n = segments.reduce((sum, s) => sum + (r.counts[s.key] ?? 0), 0);
          const title = typeof r.group === "string" ? `${r.group} ${r.label}` : r.label;
          return [title, ...segments.map((s) => (n ? `${Math.round(((r.counts[s.key] ?? 0) / n) * 100)}% (${r.counts[s.key] ?? 0})` : "n/a")), String(n)];
        })}
      />
    </figure>
  );
}

export type BarItem = {
  key: string;
  label: React.ReactNode;
  value: number;
  /** Same figure in the previous wave, drawn as a thin bar underneath. */
  previous?: number | null;
  color?: string;
  href?: string;
  /** Shown after the label, e.g. a trend tag. */
  tag?: React.ReactNode;
  /** Text for the value, e.g. "42%" (defaults to the number). */
  display?: string;
};

/** Horizontal bars, longest first as given. */
export function BarList({
  items,
  max,
  caption,
  color = "#344c98",
  compare,
  unit = "",
}: {
  items: BarItem[];
  max?: number;
  caption: string;
  color?: string;
  /** Labels for the two bars when items carry a previous figure. */
  compare?: { now: string; before: string };
  unit?: string;
}) {
  const top = max ?? Math.max(1, ...items.map((i) => Math.max(i.value, i.previous ?? 0)));
  return (
    <figure aria-label={caption} className="min-w-0">
      {compare && (
        <Legend
          items={[
            { key: "now", label: compare.now, color },
            { key: "before", label: compare.before, color: "#c5cbe0" },
          ]}
        />
      )}
      <ul className="space-y-2.5">
        {items.map((i) => {
          const body = (
            <>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-bold text-brand-950">
                  {i.label}
                  {i.tag && <span className="ml-1.5 align-middle">{i.tag}</span>}
                </span>
                <span className="shrink-0 tabular-nums text-neutral-600">
                  <b className="text-brand-950">{i.display ?? `${i.value}${unit}`}</b>
                  {i.previous !== undefined && i.previous !== null && <span className="text-[11px] text-neutral-400"> (was {i.previous}{unit})</span>}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
                <div className="h-full animate-grow rounded-full" style={{ width: `${Math.min(100, (i.value / top) * 100)}%`, background: i.color ?? color }} />
              </div>
              {compare && i.previous !== undefined && (
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-neutral-50">
                  <div className="h-full rounded-full bg-[#c5cbe0]" style={{ width: `${Math.min(100, ((i.previous ?? 0) / top) * 100)}%` }} />
                </div>
              )}
            </>
          );
          return (
            <li key={i.key}>
              {i.href ? (
                <Link href={i.href} className="-mx-2 block rounded-lg px-2 py-1 transition hover:bg-brand-50/70">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      <NumbersTable
        head={compare ? ["", compare.now, compare.before] : ["", "Value"]}
        rows={items.map((i) => [
          typeof i.label === "string" ? i.label : i.key,
          i.display ?? `${i.value}${unit}`,
          ...(compare ? [i.previous === undefined || i.previous === null ? "n/a" : `${i.previous}${unit}`] : []),
        ])}
      />
    </figure>
  );
}

export function NumbersTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-3 text-xs text-neutral-600 print:hidden">
      <summary className="cursor-pointer font-bold text-brand-700">Show the numbers</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr className="text-neutral-500">
              {head.map((h, i) => (
                <th key={i} className="py-1 pr-3 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-neutral-100">
                {r.map((c, j) => (
                  <td key={j} className={`py-1 pr-3 ${j === 0 ? "font-bold text-brand-950" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Change since the previous wave, in percentage points (or plain numbers with unit=""). */
export function Delta({ value, unit = " pts", invert = false, className = "" }: { value: number | null; unit?: string; invert?: boolean; className?: string }) {
  if (value === null) return null;
  if (value === 0) return <span className={`text-[11px] font-bold text-neutral-400 ${className}`}>no change</span>;
  const good = invert ? value < 0 : value > 0;
  return (
    <span className={`text-[11px] font-bold tabular-nums ${good ? "text-emerald-700" : "text-red-700"} ${className}`}>
      {value > 0 ? "▲" : "▼"} {Math.abs(value)}
      {unit === " pts" && Math.abs(value) === 1 ? " pt" : unit}
    </span>
  );
}

export function StatTile({
  label,
  value,
  hint,
  delta,
  accent = "#344c98",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  delta?: React.ReactNode;
  accent?: string;
}) {
  return (
    <Card className="relative overflow-hidden p-4">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: accent }} />
      <div className="text-xs font-bold text-neutral-500">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-extrabold tracking-tight text-brand-950 tabular-nums">{value}</span>
        {delta}
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-neutral-400">{hint}</div>}
    </Card>
  );
}

/** A trend tag for a Voice of Reseller theme. */
export function TrendTag({ trend }: { trend: "new" | "up" | "down" | "stable" | "gone" | null }) {
  if (!trend) return null;
  const styles = {
    new: "bg-brand-700 text-white",
    up: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200",
    down: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200",
    stable: "bg-neutral-100 text-neutral-600",
    gone: "bg-neutral-100 text-neutral-500",
  };
  const label = { new: "New", up: "More often", down: "Less often", stable: "Stable", gone: "Not raised" };
  return <span className={`inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${styles[trend]}`}>{label[trend]}</span>;
}
