"use client";

import Link from "next/link";
import { MAX_SELECTED, PORTAL_NAMES } from "@/lib/jobs/board";
import { applyHref, setPicked, usePicked, type Picked } from "@/lib/jobs/selection";

const box = "h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-40";

export function SelectBox({ job, applied }: { job: Picked; applied: boolean }) {
  const picked = usePicked();
  if (applied) return null;
  const on = picked.some((p) => p.id === job.id);
  return (
    <label className="-m-2 cursor-pointer p-2"><input type="checkbox" checked={on} disabled={!on && picked.length >= MAX_SELECTED} aria-label={`Select ${job.title}`} onChange={() => setPicked(on ? picked.filter((p) => p.id !== job.id) : [...picked, job])} className={box} /></label>
  );
}

export function SelectPage({ jobs }: { jobs: Picked[] }) {
  const picked = usePicked();
  if (!jobs.length) return null;
  const here = jobs.filter((j) => picked.some((p) => p.id === j.id)).length;
  const all = here === jobs.length;
  return (
    <label className="mt-3 flex w-fit cursor-pointer items-center gap-3 px-4 text-sm font-semibold text-slate-700 md:px-5">
      <input type="checkbox" checked={all} ref={(el) => { if (el) el.indeterminate = here > 0 && !all; }} onChange={() => setPicked(all ? picked.filter((p) => !jobs.some((j) => j.id === p.id)) : [...picked, ...jobs.filter((j) => !picked.some((p) => p.id === j.id))])} className={box} />
      Select all on this page <span className="font-normal text-slate-500">(up to {MAX_SELECTED} at a time)</span>
    </label>
  );
}

export function SelectBar() {
  const picked = usePicked();
  if (!picked.length) return null;
  const count = new Map<string, number>();
  for (const p of picked) count.set(p.portal, (count.get(p.portal) ?? 0) + 1);
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(16,24,40,0.08)]" role="region" aria-label="Selected jobs">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2">
        <p className="mr-auto text-sm text-slate-600"><b className="text-slate-900">{picked.length} {picked.length === 1 ? "job" : "jobs"} selected</b><span className="block text-xs">{[...count].map(([p, n]) => `${PORTAL_NAMES[p] ?? p} ${n}`).join(" · ")}{picked.length >= MAX_SELECTED && " · that is the most at one time"}</span></p>
        <button type="button" onClick={() => setPicked([])} className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Clear</button>
        <Link href={applyHref(picked)} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">Apply to selected jobs</Link>
      </div>
    </div>
  );
}
