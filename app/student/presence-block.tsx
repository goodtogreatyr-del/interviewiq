"use client";

import { Camera } from "lucide-react";
import KpiLabel from "@/components/kpi-label";
import { MODE_LABELS, clock } from "@/lib/interviews/modes";
import { DELIVERY_DIMENSIONS, DELIVERY_LABELS, PRESENCE_DIMENSIONS, PRESENCE_LABELS, type PresenceData } from "@/lib/interviews/presence";

const colour = (v: number) => (v >= 70 ? "bg-emerald-500" : v >= 60 ? "bg-amber-500" : "bg-rose-500");

function Bars({ title, keys, labels, values }: { title: string; keys: readonly string[]; labels: Record<string, string>; values: Record<string, unknown> }) {
  const shown = keys.filter((k) => typeof values[k] === "number");
  if (!shown.length) return null;
  return (
    <div className="mt-5">
      <h5 className="text-sm font-semibold text-slate-900">{title}</h5>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {shown.map((k) => (
          <div key={k} className="rounded-xl bg-white p-3">
            <div className="flex justify-between gap-3 text-sm"><KpiLabel k={k} label={labels[k]} className="text-slate-700" /><strong className="text-slate-900">{values[k] as number}/100</strong></div>
            <div className="mt-2 h-2 rounded-full bg-slate-200"><div className={`h-2 rounded-full ${colour(values[k] as number)}`} style={{ width: `${values[k] as number}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <div><h5 className="text-sm font-semibold text-slate-900">{title}</h5><ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">{items.map((o, i) => <li key={i}>{o}</li>)}</ul></div>;
}

// One on-camera report for students and the placement team. onJump is given when the video can be played,
// so pressing a moment opens the video at that second.
export default function PresenceBlock({ data, overall, onJump }: { data: PresenceData; overall: number; onJump?: (seconds: number) => void }) {
  const mode = data._mode ?? "frames";
  const basis = mode === "deep"
    ? `From the recording with sound${typeof data._coverage === "number" ? `. The reviewer opened ${data._coverage}% of it` : ""}.`
    : `From ${data._frames ?? "several"} pictures taken every ${mode === "full" ? "5" : "20"} seconds, spread across the interview.`;
  const phases = data._phases;
  return (
    <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-600 text-white"><Camera size={17} /></span>
          <div>
            <h4 className="font-semibold text-slate-900">On-camera presence</h4>
            <p className="text-xs leading-5 text-slate-500"><b className="text-violet-700">{MODE_LABELS[mode] ?? mode}</b> · {basis}</p>
          </div>
        </div>
        <div className="text-right"><span className="text-3xl font-bold text-violet-700">{overall}</span><span className="text-sm text-slate-500"> / 100</span></div>
      </div>

      {data._summary && <p className="mt-4 text-sm leading-6 text-slate-700">{data._summary}</p>}

      {phases && (
        <div className="mt-5">
          <h5 className="text-sm font-semibold text-slate-900">How it held up</h5>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([["First third", phases.start], ["Middle", phases.middle], ["Last third", phases.end]] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl bg-white p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{value}</p>
                <div className="mt-2 h-1.5 rounded-full bg-slate-200"><div className={`h-1.5 rounded-full ${colour(value)}`} style={{ width: `${value}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Bars title="What was seen" keys={PRESENCE_DIMENSIONS} labels={PRESENCE_LABELS} values={data} />
      {data._delivery && <Bars title="How it sounded" keys={DELIVERY_DIMENSIONS} labels={DELIVERY_LABELS} values={data._delivery} />}

      {data._moments && data._moments.length > 0 && (
        <div className="mt-5">
          <h5 className="text-sm font-semibold text-slate-900">Moments to look at</h5>
          <ul className="mt-2 space-y-2">
            {data._moments.map((m, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-white p-3 text-sm leading-6">
                {onJump
                  ? <button type="button" onClick={() => onJump(m.at_seconds)} title="Play the video from here" className="h-7 shrink-0 rounded-lg bg-violet-600 px-2.5 text-xs font-bold text-white hover:bg-violet-700">▶ {clock(m.at_seconds)}</button>
                  : <span className="h-7 shrink-0 rounded-lg bg-slate-100 px-2.5 text-xs font-bold leading-7 text-slate-600">{clock(m.at_seconds)}</span>}
                <span className="text-slate-700"><b className={m.kind === "strong" ? "text-emerald-700" : "text-rose-700"}>{m.kind === "strong" ? "Strong" : "Work on this"}:</b> {m.what} {m.tip && <span className="text-slate-500">{m.tip}</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <List title="What the camera showed" items={data._observations} />
        <List title="Fix before the real interview" items={data._improvements} />
      </div>
    </div>
  );
}
