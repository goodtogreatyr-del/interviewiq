"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";

export type PickStudent = { id: string; name: string; section: string | null; domain: string | null; reports: number; latest: number | null };

export default function StudentPicker({ students, current }: { students: PickStudent[]; current: string | null }) {
  const [text, setText] = useState("");
  const [section, setSection] = useState("");
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    return students.filter((s) => (!q || `${s.name} ${s.domain ?? ""}`.toLowerCase().includes(q)) && (!section || s.section === section));
  }, [students, text, section]);
  const chosen = students.find((s) => s.id === current);

  return (
    <details open={!current ? true : undefined} className="group rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-6 lg:self-start">
      <summary className="cursor-pointer text-sm font-bold text-slate-900">{chosen ? <>Student: {chosen.name} <span className="font-semibold text-indigo-600 group-open:hidden">(change)</span></> : "Choose a student"}</summary>
      <label className="relative mt-3 block"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or domain" aria-label="Search students" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" /></label>
      <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">All sections</option><option value="A">Section A</option><option value="B">Section B</option><option value="IB">Section IB</option></select>
      <ul className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto">
        {shown.map((s) => (
          <li key={s.id}><Link href={`/workspace/reports?student=${s.id}`} aria-current={s.id === current ? "true" : undefined} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${s.id === current ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-800">{s.name}</span><span className="block truncate text-xs text-slate-500">{s.section ? `Section ${s.section} · ` : ""}{s.domain || "Domain not set"}</span></span>
            <span className="shrink-0 text-right text-xs text-slate-500">{s.reports ? <><b className="block text-sm text-slate-900">{s.latest ?? "–"}</b>{s.reports} {s.reports === 1 ? "report" : "reports"}</> : "No reports"}</span>
          </Link></li>
        ))}
        {!shown.length && <li className="px-3 py-6 text-center text-sm text-slate-500">No students match.</li>}
      </ul>
    </details>
  );
}
