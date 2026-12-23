"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, LifeBuoy, XCircle } from "lucide-react";
import { RUNBOOK } from "@/lib/health/runbook";
import type { Snapshot } from "@/lib/health/server";
import GrantExtra from "./grant-extra";
import TechieHustle from "./techie-hustle";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

// Each red light names the fix that repairs it, so nobody has to remember the steps or find them in a chat.
function Light({ ok, label, note, fixId }: { ok: boolean; label: string; note: string; fixId?: string }) {
  const [open, setOpen] = useState(false);
  const fix = !ok && fixId ? RUNBOOK.find((f) => f.id === fixId) : undefined;
  return (
    <div className={`rounded-xl border p-4 ${ok ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
      <div className="flex items-start gap-3">
        {ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />}
        <div className="min-w-0">
          <p className={`text-sm font-bold ${ok ? "text-emerald-900" : "text-rose-900"}`}>{label}</p>
          <p className={`mt-0.5 text-xs leading-5 ${ok ? "text-emerald-800/80" : "text-rose-800/80"}`}>{note}</p>
          {fix && (
            <>
              <button onClick={() => setOpen((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-rose-800 underline">
                {open ? "Hide the fix" : "Show me the fix"} <ChevronDown size={13} className={open ? "rotate-180" : ""} />
              </button>
              {open && <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs leading-5 text-rose-900">{fix.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HealthPanel({ snapshot, collegeId, canManage }: { snapshot: Snapshot; collegeId: string; canManage: boolean }) {
  const [openFix, setOpenFix] = useState<string | null>(null);
  const s = snapshot;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Light ok={s.dbOk} label="Database" note={s.dbOk ? "Reachable and answering." : "The database did not answer. Students cannot sign in."} fixId="database-down" />
        <Light ok={s.openaiOk} label="Interview voice key" note={s.openaiOk ? "OpenAI key is set on the server." : "OPENAI_API_KEY is missing. No interview can start."} fixId="openai-missing" />
        <Light ok={s.apifyOk} label="Job search key" note={s.apifyOk ? "Apify token is set." : "APIFY_TOKEN is missing. Job fetching will not run."} fixId="apify-missing" />
        <Light ok={s.summary.last_hour === 0} label="Errors in the last hour" note={s.summary.last_hour === 0 ? "Nothing broke in the last hour." : `${s.summary.last_hour} recorded. See the list below.`} fixId="reports-missing" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="font-bold text-slate-900">Last 24 hours</h3>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Interviews started</dt><dd className="text-lg font-bold text-slate-900">{s.interviews24h}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Errors recorded</dt><dd className={`text-lg font-bold ${s.summary.last_day ? "text-rose-600" : "text-emerald-600"}`}>{s.summary.last_day}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Errors this week</dt><dd className="text-lg font-bold text-slate-900">{s.summary.last_week}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Interviews stuck over a day</dt><dd className={`text-lg font-bold ${s.stuck ? "text-amber-600" : "text-emerald-600"}`}>{s.stuck}</dd></div>
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">A stuck interview is one a student opened but never finished. A few are normal; a sudden jump means the voice connection is failing on that network.</p>

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-800">Interview limit per student</p>
            <p className="mt-1 text-sm text-slate-600">HR: <b>{s.hrLimit ?? "no limit"}</b> · Domain: <b>{s.domainLimit ?? "no limit"}</b></p>
            <p className="mt-2 text-xs leading-5 text-slate-500">An attempt counts only when the interview records something, so a failed start is not charged to the student.</p>
          </div>
          {canManage && <GrantExtra collegeId={collegeId} />}

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-800">Uptime alert</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">Point a free monitor at <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">/api/health</code>. It answers 200 when everything is healthy and 503 when it is not. Ask Techie Hustle for the exact steps.</p>
          </div>
        </section>

        <div className="space-y-6">
          <TechieHustle />

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold text-slate-900">Recent errors</h3>
              <span className="text-xs text-slate-400">{s.summary.newest ? `Newest: ${when(s.summary.newest)}` : "Nothing recorded yet"}</span>
            </div>
            {s.errors.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-emerald-50 p-4"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /><p className="text-sm leading-6 text-emerald-900">No errors recorded. Anything that breaks for a signed-in user appears here within seconds.</p></div>
            ) : (
              <ul className="mt-3 max-h-[26rem] divide-y divide-slate-100 overflow-auto pr-1">
                {s.errors.map((row) => (
                  <li key={row.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${row.source === "client" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{row.source === "client" ? "Browser" : "Server"}</span>
                      <span className="text-xs font-semibold text-slate-700">{row.area}</span>
                      <span className="text-xs text-slate-400">{when(row.created_at)}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-800">{row.message}</p>
                    {row.detail && <details className="mt-1"><summary className="cursor-pointer text-xs font-medium text-slate-500">Technical detail</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-600">{row.detail}</pre></details>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2"><LifeBuoy size={18} className="text-indigo-600" /><h3 className="font-bold text-slate-900">Fix-it guides</h3></div>
        <p className="mt-1 text-sm text-slate-500">Every common problem and the exact steps. Nothing here needs to be remembered.</p>
        <div className="mt-4 divide-y divide-slate-100">
          {RUNBOOK.map((fix) => (
            <div key={fix.id} className="py-3">
              <button onClick={() => setOpenFix(openFix === fix.id ? null : fix.id)} className="flex w-full items-center justify-between gap-3 text-left">
                <span className="text-sm font-semibold text-slate-800">{fix.title}</span>
                <ChevronDown size={16} className={`shrink-0 text-slate-400 ${openFix === fix.id ? "rotate-180" : ""}`} />
              </button>
              {openFix === fix.id && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-slate-500">When: {fix.when}</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-700">{fix.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                  {fix.note && <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-xs leading-5 text-amber-900"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{fix.note}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
