"use client";

import Link from "next/link";
import { applyHref, MAX_SELECTED, PORTAL_NAMES } from "@/lib/jobs/board";
import { clearPicked, setPicked, usePicked, type Picked } from "@/lib/jobs/selection";

const box = "h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-40";

export function SelectBox({ job, applied, scope }: { job: Picked; applied: boolean; scope: string }) {
  const picked = usePicked(scope);
  if (applied) return null;
  const on = picked.some((p) => p.id === job.id);
  return (
    <label className="-m-2 cursor-pointer p-2"><input type="checkbox" checked={on} disabled={!on && picked.length >= MAX_SELECTED} aria-label={`Select ${job.title}`} onChange={() => setPicked(scope, on ? picked.filter((p) => p.id !== job.id) : [...picked, job])} className={box} /></label>
  );
}

// One page holds at most 15 jobs, the most that can be applied to at one time. One press ticks them all, the next unticks.
// noun: what is ticked ("jobs", or "posts with an email" on the Hot tab)
export function SelectPage({ jobs, scope, page, pages, noun = "jobs" }: { jobs: Picked[]; scope: string; page: number; pages: number; noun?: string }) {
  const picked = usePicked(scope);
  if (!jobs.length) return null;
  const mine = (id: string) => jobs.some((j) => j.id === id);
  const here = picked.filter((p) => mine(p.id)).length;
  const full = here > 0 && (here === jobs.length || picked.length >= MAX_SELECTED);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 md:px-5">
      <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-semibold text-slate-700">
        <input type="checkbox" checked={full} ref={(el) => { if (el) el.indeterminate = here > 0 && !full; }} onChange={() => setPicked(scope, full ? picked.filter((p) => !mine(p.id)) : [...picked, ...jobs.filter((j) => !picked.some((p) => p.id === j.id))])} className={box} />
        {full ? "Unselect all" : noun === "jobs" ? `Select all ${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} on this page` : jobs.length > MAX_SELECTED ? `Select the first ${MAX_SELECTED} ${noun}` : `Select all ${jobs.length} ${noun}`}
      </label>
      {pages > 1 && noun === "jobs" && <span className="text-xs text-slate-500">Page {page} of {pages}. Apply to this page, then go to the next one.</span>}
      {noun !== "jobs" && <span className="text-xs text-slate-500">Up to {MAX_SELECTED} at a time. They get your CV by email from your own Gmail.</span>}
    </div>
  );
}

// mode "email": hot posts with an email address in them, sent from the student's own Gmail
export function SelectBar({ scope, role, from, mode = "apply" }: { scope: string; role: string; from: string; mode?: "apply" | "email" }) {
  const picked = usePicked(scope);
  if (!picked.length) return null;
  const count = new Map<string, number>();
  for (const p of picked) count.set(p.portal, (count.get(p.portal) ?? 0) + 1);
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(16,24,40,0.08)]" role="region" aria-label="Selected jobs">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2">
        <p className="mr-auto text-sm text-slate-600"><b className="text-slate-900">{picked.length} {picked.length === 1 ? "job" : "jobs"} selected</b><span className="block text-xs">{mode === "email" ? "Posts with an email address" : [...count].map(([p, n]) => `${PORTAL_NAMES[p] ?? p} ${n}`).join(" · ")}{picked.length >= MAX_SELECTED && " · that is the most at one time"}</span></p>
        <button type="button" onClick={clearPicked} className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Clear</button>
        {mode === "email" ? <Link href={`/jobs/email-apply?${new URLSearchParams({ ids: picked.map((p) => p.id).join(","), from }).toString()}`} onClick={() => window.setTimeout(clearPicked, 1500)} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">Apply by email</Link> : <Link href={applyHref([...picked].sort((a, b) => a.portal.localeCompare(b.portal)).map((p) => p.id), role, from)} onClick={() => window.setTimeout(clearPicked, 1500)} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">Apply to selected jobs</Link>}
      </div>
    </div>
  );
}
