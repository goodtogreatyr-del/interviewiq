"use client";

import { Fragment, useState } from "react";
import KpiLabel from "@/components/kpi-label";
import { dayText, durationText, kpisFor, scoreOf, timeText, typeText, type ReportEntry, type ReportTab } from "@/lib/reports";
import { MODE_LABELS } from "@/lib/interviews/modes";

const RECENT = 5;
const tint = (v: number) => (v >= 70 ? "bg-emerald-100 text-emerald-900" : v >= 60 ? "bg-amber-100 text-amber-900" : "bg-rose-100 text-rose-900");

function Delta({ from, to }: { from: number | null; to: number | null }) {
  if (from === null || to === null) return <span className="text-slate-300">–</span>;
  const d = to - from;
  return <span className={`font-bold ${d > 0 ? "text-emerald-700" : d < 0 ? "text-rose-700" : "text-slate-500"}`}>{d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : "same"}</span>;
}

// Every interview is a column, oldest on the left, so each skill is read straight across.
export default function KpiCompare({ tab, list, onOpenReport }: { tab: ReportTab; list: ReportEntry[]; onOpenReport: (e: ReportEntry) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(-RECENT);
  const rows = kpisFor(tab, shown);
  const overall = shown.map((e) => scoreOf(tab, e));
  const ends = (values: Array<number | null>) => { const seen = values.filter((v) => v !== null); return seen.length > 1 ? { from: seen[0], to: seen[seen.length - 1] } : { from: null, to: null }; };
  const sticky = "sticky left-0 z-10 bg-white";

  const cells = (values: Array<number | null>, strong = false) => values.map((v, i) => {
    const before = values.slice(0, i).filter((x) => x !== null).at(-1) ?? null;
    const d = v !== null && before !== null ? v - before : 0;
    return (
      <td key={i} className="p-1">
        {v === null ? <span className="block rounded-lg bg-slate-50 py-2 text-center text-xs text-slate-300">–</span> : (
          <span className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${tint(v)} ${strong ? "text-lg font-bold" : "text-sm font-semibold"}`}>{v}{d !== 0 && <span className="text-[10px] font-bold opacity-70" title={`${d > 0 ? "Up" : "Down"} ${Math.abs(d)} from the interview before`}>{d > 0 ? `▲${d}` : `▼${-d}`}</span>}</span>
        )}
      </td>
    );
  });

  return (
    <div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              <th className={`${sticky} min-w-[116px] border-b border-slate-200 p-3 align-bottom text-xs font-semibold text-slate-500 sm:min-w-[190px]`}>Oldest to latest →</th>
              {shown.map((e) => (
                <th key={e.id} className="min-w-[88px] sm:min-w-[128px] border-b border-slate-200 p-1 align-bottom font-normal">
                  <button type="button" onClick={() => onOpenReport(e)} title="Open the full report" className="w-full rounded-lg p-2 text-center hover:bg-indigo-50">
                    <b className="block text-sm text-slate-900">{dayText(e.date)}</b>
                    <span className="block text-[11px] text-slate-400">{timeText(e.date)}</span>
                    <span className="mt-1 block text-xs font-semibold leading-4 text-indigo-700">{typeText(e)}</span>
                    {tab === "VIDEO" && <span className="mt-0.5 block text-[11px] leading-4 text-violet-700">{MODE_LABELS[e.mode]}</span>}
                    <span className="mt-0.5 block text-[11px] text-slate-500">{durationText(e.seconds)}</span>
                  </button>
                </th>
              ))}
              {shown.length > 1 && <th className="min-w-[80px] border-b border-slate-200 p-3 text-center align-bottom text-xs font-semibold text-slate-500">First to latest</th>}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className={`${sticky} p-3 text-sm font-bold text-slate-900`}>{tab === "VIDEO" ? "On-camera score" : "Overall score"}</th>
              {cells(overall, true)}
              {shown.length > 1 && <td className="p-2 text-center text-sm"><Delta {...ends(overall)} /></td>}
            </tr>
            {rows.map((r, i) => (
              <Fragment key={r.key}>
                {r.group && r.group !== rows[i - 1]?.group && <tr><th colSpan={shown.length + 2} className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500"><span className="sticky left-3">{r.group}</span></th></tr>}
                <tr>
                  <th scope="row" className={`${sticky} px-2 py-1 sm:px-3 text-xs font-medium leading-4 text-slate-700 sm:text-sm sm:leading-5`}><KpiLabel k={r.key} label={r.label} /></th>
                  {cells(r.values)}
                  {shown.length > 1 && <td className="p-2 text-center text-xs"><Delta {...ends(r.values)} /></td>}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-200" /> 70 and above: strong</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-200" /> 60 to 69: okay</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-rose-200" /> Below 60: needs work</span>
        <span>▲▼ change from the interview before</span>
        {list.length > RECENT && <button type="button" onClick={() => setAll((v) => !v)} className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50">{all ? `Show latest ${RECENT}` : `Show all ${list.length}`}</button>}
      </div>
    </div>
  );
}
