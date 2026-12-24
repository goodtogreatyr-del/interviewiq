"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, ThumbsUp, Wrench } from "lucide-react";
import { dayText, durationText, pointsFor, scoreOf, themesFor, timeText, typeText, type ReportEntry, type ReportTab } from "@/lib/reports";

type Side = "strong" | "weak";
const LOOK = {
  strong: { title: "Strengths", other: "what to improve", Icon: ThumbsUp, line: "#10b981", on: "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100", text: "text-emerald-700", chip: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  weak: { title: "Areas to improve", other: "the strengths", Icon: Wrench, line: "#f43f5e", on: "border-rose-400 bg-rose-50 ring-2 ring-rose-100", text: "text-rose-700", chip: "bg-rose-100 text-rose-800", dot: "bg-rose-500" },
} as const;

type Line = { d: string; color: string };

// Overall picture -> strengths or improvements -> interviews by date -> key points. Only the branch that was
// opened is on screen, so there is never more than one interview's text to read at a time.
export default function MindMap({ tab, list, title, onOpenReport }: { tab: ReportTab; list: ReportEntry[]; title: string; onOpenReport: (e: ReportEntry) => void }) {
  const [side, setSide] = useState<Side | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const box = useRef<HTMLDivElement | null>(null);

  const themes = themesFor(tab, list);
  const newest = [...list].reverse();
  const current = newest.find((e) => e.id === picked) ?? null;
  const scores = list.map((e) => scoreOf(tab, e)).filter((v): v is number => v !== null);
  const average = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  // curves between the open nodes, drawn only where the columns sit side by side
  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const draw = () => {
      if (window.innerWidth < 1024) { setLines([]); return; }
      const frame = root.getBoundingClientRect();
      const at = (name: string) => root.querySelector<HTMLElement>(`[data-node="${name}"]`)?.getBoundingClientRect();
      const curve = (from: string, to: string, color: string): Line | null => {
        const a = at(from);
        const b = at(to);
        if (!a || !b) return null;
        const x1 = a.right - frame.left, y1 = a.top + a.height / 2 - frame.top, x2 = b.left - frame.left, y2 = b.top + Math.min(b.height / 2, 44) - frame.top;
        const mid = (x1 + x2) / 2;
        return { d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`, color };
      };
      const next: Array<Line | null> = [curve("root", "strong", LOOK.strong.line), curve("root", "weak", LOOK.weak.line)];
      if (side) for (const e of list) next.push(curve(side, e.id, LOOK[side].line));
      if (side && picked) next.push(curve(picked, "points", LOOK[side].line));
      setLines(next.filter((l): l is Line => l !== null));
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(root);
    return () => watch.disconnect();
  }, [side, picked, list]);

  const points = (e: ReportEntry, side: Side) => (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">{typeText(e)} · {dayText(e.date)}, {timeText(e.date)} · {durationText(e.seconds)}</p>
            <p className={`mt-1 text-sm font-bold ${LOOK[side].text}`}>{LOOK[side].title}</p>
            <ul className="mt-2 space-y-2">
              {pointsFor(tab, e, side).map((p, i) => <li key={i} className="flex gap-2 text-sm leading-6 text-slate-700"><span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${LOOK[side].dot}`} />{p}</li>)}
              {!pointsFor(tab, e, side).length && <li className="text-sm text-slate-500">Nothing was noted here for this interview.</li>}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setSide(side === "strong" ? "weak" : "strong")} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">See {LOOK[side].other}</button>
              <button type="button" onClick={() => onOpenReport(e)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">Open full report</button>
            </div>
          </div>
  );

  return (
    <div ref={box} className="relative">
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block">
        {lines.map((l, i) => <path key={i} d={l.d} fill="none" stroke={l.color} strokeWidth="2" strokeOpacity="0.55" />)}
      </svg>
      <div className={`relative grid gap-5 lg:items-center lg:gap-x-9 ${side ? "lg:grid-cols-[120px_220px_220px_minmax(0,1fr)]" : "lg:grid-cols-[120px_minmax(0,1fr)]"}`}>
        <div data-node="root" className="rounded-2xl bg-slate-900 p-4 text-center text-white">
          <p className="text-xs font-semibold text-slate-300">{title}</p>
          <p className="mt-1 text-3xl font-bold">{average ?? "–"}</p>
          <p className="text-[11px] text-slate-400">average of {list.length} {list.length === 1 ? "interview" : "interviews"}</p>
        </div>

        <div className="space-y-4">
          {(["strong", "weak"] as const).map((s) => {
            const look = LOOK[s];
            return (
              <button key={s} data-node={s} type="button" aria-expanded={side === s} onClick={() => { setSide(side === s ? null : s); setPicked(null); }}
                className={`w-full rounded-2xl border bg-white p-4 text-left transition ${side === s ? look.on : "border-slate-200 hover:border-slate-400"}`}>
                <span className={`flex items-center justify-between gap-2 text-sm font-bold ${look.text}`}><span className="flex items-center gap-2"><look.Icon size={16} /> {s === "strong" && (themes.strong[0]?.average ?? 0) < 70 ? "Strongest so far" : look.title}</span><ChevronRight size={16} className={`transition ${side === s ? "rotate-90 lg:rotate-0" : ""}`} /></span>
                <span className="mt-2 block space-y-1">
                  {themes[s].map((t) => <span key={t.label} className="flex justify-between gap-2 text-xs leading-5 text-slate-600"><span>{t.label}</span><b className="text-slate-900">{t.average}<span className="font-normal text-slate-400"> avg</span></b></span>)}
                </span>
                <span className="mt-2 block text-[11px] text-slate-400">{side === s ? "Now pick an interview" : "Click to see it date by date"}</span>
              </button>
            );
          })}
        </div>

        {side && (
          <ul className="space-y-2 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
            {newest.map((e) => (
              <li key={e.id}>
                <button data-node={e.id} type="button" aria-expanded={picked === e.id} onClick={() => setPicked(picked === e.id ? null : e.id)}
                  className={`w-full rounded-xl border bg-white p-3 text-left transition ${picked === e.id ? LOOK[side].on : "border-slate-200 hover:border-slate-400"}`}>
                  <span className="flex items-start justify-between gap-2"><b className="text-sm text-slate-900">{dayText(e.date)}</b><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${LOOK[side].chip}`}>{pointsFor(tab, e, side).length} {pointsFor(tab, e, side).length === 1 ? "point" : "points"}</span></span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">{typeText(e)} · {durationText(e.seconds)} · score {scoreOf(tab, e)}</span>
                </button>
                {picked === e.id && <div className="mt-2 lg:hidden">{points(e, side)}</div>}
              </li>
            ))}
          </ul>
        )}

        {side && current && <div data-node="points" className="hidden lg:block">{points(current, side)}</div>}
      </div>
    </div>
  );
}

