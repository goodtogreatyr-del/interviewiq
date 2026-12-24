"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { batchesOf, matches, scopeTo, sectionName, sortSections, type DashData, type Kind } from "@/lib/dashboard";

// Batch, then section, then student. On a phone this is one drop-down, on a laptop a list that stays in view.
export default function StudentPicker({ data, current }: { data: DashData; current: string | null }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [batch, setBatch] = useState("");
  const [section, setSection] = useState("");
  const [kind, setKind] = useState<Kind>("any");
  const batches = useMemo(() => batchesOf(data), [data]);
  const sections = useMemo(() => sortSections(scopeTo(data, batch, "").students.map((s) => s.section)), [data, batch]);

  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    const scoped = scopeTo(data, batch, section);
    return scoped.students.map((s) => ({ ...s, mine: scoped.interviews.filter((i) => i.student === s.id && matches(i, kind)) }))
      .filter((s) => (!q || `${s.name} ${s.email}`.toLowerCase().includes(q)) && (kind === "any" || s.mine.length > 0 || s.id === current))
      .sort((a, b) => Number(b.mine.length > 0) - Number(a.mine.length > 0) || a.name.localeCompare(b.name));
  }, [data, text, batch, section, kind, current]);
  const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

  return (
    <aside aria-label="Choose a student" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-6 lg:self-start">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        <select value={batch} onChange={(e) => { setBatch(e.target.value); setSection(""); }} aria-label="Batch" className={field}><option value="">All batches</option>{batches.map((b) => <option key={b}>{b}</option>)}</select>
        <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section" className={field}><option value="">All sections</option>{sections.map((s) => <option key={s} value={s}>{sectionName(s)}</option>)}</select>
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label="Interview type" className={field}><option value="any">Every interview type</option><option value="hr">Gave an HR interview</option><option value="domain">Gave a Domain interview</option><option value="voice">Gave a voice interview</option><option value="video">Gave a video interview</option></select>
        <label className="relative block"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Student name" aria-label="Search students" className={`${field} pl-9`} /></label>
      </div>
      <select value={current ?? ""} onChange={(e) => { if (e.target.value) router.push(`/workspace/reports?student=${e.target.value}`); }} aria-label="Student" className={`${field} mt-2 font-semibold lg:hidden`}><option value="">Choose a student ({rows.length})</option>{rows.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.mine.length})</option>)}</select>
      <ul className="mt-3 hidden max-h-[60vh] space-y-1 overflow-y-auto lg:block">
        {rows.map((s) => { const videos = s.mine.filter((i) => i.mode !== "audio").length; return (
          <li key={s.id}><Link href={`/workspace/reports?student=${s.id}`} aria-current={s.id === current ? "true" : undefined} className={`block rounded-lg px-3 py-2 ${s.id === current ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-slate-50"}`}>
            <span className="block truncate text-sm font-semibold text-slate-900">{s.name}</span>
            <span className="block text-xs leading-5 text-slate-500">{sectionName(s.section)} · {s.mine.length ? `${s.mine.length} ${s.mine.length === 1 ? "interview" : "interviews"}` : "no interviews"}{videos > 0 && `, ${videos} on video`}</span>
          </Link></li>
        ); })}
        {!rows.length && <li className="px-3 py-6 text-center text-sm text-slate-500">No students match.</li>}
      </ul>
    </aside>
  );
}
