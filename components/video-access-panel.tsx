"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MODE_LABELS, MODE_NOTES, RECORDING_DAYS } from "@/lib/interviews/modes";

type Student = { id: string; full_name: string; email: string; section: string | null; specialization: string | null; video_intense_allowed: boolean; video_deep_allowed: boolean };
type Right = "video_intense_allowed" | "video_deep_allowed";

const MODES = [
  { mode: "audio", who: "Every student", cost: "" },
  { mode: "frames", who: "Every student", cost: "" },
  { mode: "full", who: "Only students you choose", cost: "" },
  { mode: "deep", who: "Only students you choose", cost: "Costs the most, so give it to a shortlist." },
] as const;

// The placement team decides here, student by student, who gets the two stronger video interviews.
export default function VideoAccessPanel({ collegeId, canEdit, deepReady }: { collegeId: string; canEdit: boolean; deepReady: boolean | null }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void (async () => {
      const supabase = createClient();
      const all: Student[] = [];
      for (let from = 0; from < 5000; from += 1000) {
        const { data, error } = await supabase.from("student_profiles")
          .select("id, full_name, email, section, specialization, video_intense_allowed, video_deep_allowed")
          .eq("college_id", collegeId).order("full_name").order("id").range(from, from + 999);
        if (error) { setNote({ ok: false, text: "The student list could not be loaded. Refresh the page." }); break; }
        all.push(...((data ?? []) as Student[]));
        if ((data ?? []).length < 1000) break;
      }
      setStudents(all);
      setLoading(false);
    })();
  }, [collegeId]);

  const visible = useMemo(() => {
    const words = search.trim().toLowerCase();
    return students.filter((s) =>
      (!words || `${s.full_name} ${s.email} ${s.specialization ?? ""}`.toLowerCase().includes(words)) &&
      (show === "all" || (show === "intense" && s.video_intense_allowed) || (show === "deep" && s.video_deep_allowed) || (show.startsWith("section:") && s.section === show.slice(8))));
  }, [students, search, show]);

  async function give(ids: string[], right: Right, value: boolean) {
    if (!ids.length || busy) return;
    setBusy(true);
    setNote(null);
    const { error } = await createClient().rpc("set_student_video_access", {
      p_student_ids: ids,
      p_intense: right === "video_intense_allowed" ? value : null,
      p_deep: right === "video_deep_allowed" ? value : null,
    });
    if (error) {
      setNote({ ok: false, text: "Not saved. Only a college admin or placement head can change this." });
    } else {
      const set = new Set(ids);
      setStudents((list) => list.map((s) => (set.has(s.id) ? { ...s, [right]: value } : s)));
      const who = ids.length === 1 ? students.find((s) => s.id === ids[0])?.full_name ?? "1 student" : `${ids.length} students`;
      setNote({ ok: true, text: `Saved. “${MODE_LABELS[right === "video_deep_allowed" ? "deep" : "full"]}” is now ${value ? "on" : "off"} for ${who}. They see the change when they refresh.` });
      setPicked(new Set());
    }
    setBusy(false);
  }

  const toggle = (s: Student, right: Right) => (
    <button type="button" role="switch" aria-checked={s[right]} aria-label={`${MODE_LABELS[right === "video_deep_allowed" ? "deep" : "full"]} for ${s.full_name}`} disabled={!canEdit || busy} onClick={() => void give([s.id], right, !s[right])}
      className={`relative h-6 w-11 rounded-full transition disabled:opacity-60 ${s[right] ? "bg-violet-600" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${s[right] ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
  const allPicked = visible.length > 0 && visible.every((s) => picked.has(s.id));

  return (
    <section className="mt-10 rounded-2xl border border-violet-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-600 text-white"><Camera size={17} /></span>
        <div>
          <h2 className="font-bold text-slate-900">Interview modes and student rights</h2>
          <p className="text-xs leading-5 text-slate-500">Works for HR and Domain interviews. A student never sees a mode they have not been given.</p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {MODES.map((m) => (
          <div key={m.mode} className="rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-900">{MODE_LABELS[m.mode]}</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">{MODE_NOTES[m.mode]} {m.cost}</p>
            <p className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold ${m.who === "Every student" ? "bg-emerald-50 text-emerald-700" : "bg-violet-50 text-violet-700"}`}>{m.who}</p>
            {m.mode === "deep" && deepReady !== null && <p className={`mt-2 text-xs font-semibold ${deepReady ? "text-emerald-700" : "text-rose-700"}`}>{deepReady ? "Your OpenAI account can use this mode." : "Your OpenAI account does not have the full-video model yet. Do not give this right until it does."}</p>}
          </div>
        ))}
      </div>

      <h3 className="mt-7 text-sm font-bold text-slate-900">Give rights to students</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or domain" aria-label="Search students" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
        </label>
        <select value={show} onChange={(e) => setShow(e.target.value)} aria-label="Filter students" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="all">All students</option>
          <option value="section:A">Section A</option>
          <option value="section:B">Section B</option>
          <option value="section:IB">Section IB</option>
          <option value="intense">Has Intense</option>
          <option value="deep">Has Deep &amp; Intense</option>
        </select>
      </div>

      {picked.size > 0 && canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-violet-50 p-3 text-xs">
          <b className="mr-1 text-violet-900">{picked.size} selected</b>
          {([["video_intense_allowed", true, "Intense on"], ["video_intense_allowed", false, "Intense off"], ["video_deep_allowed", true, "Deep & Intense on"], ["video_deep_allowed", false, "Deep & Intense off"]] as const).map(([right, value, label]) => (
            <button key={label} type="button" disabled={busy} onClick={() => void give([...picked], right, value)} className={`rounded-lg px-3 py-1.5 font-semibold disabled:opacity-60 ${value ? "bg-violet-600 text-white" : "border border-violet-300 bg-white text-violet-800"}`}>{label}</button>
          ))}
        </div>
      )}
      {note && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${note.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{note.text}</p>}

      <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="w-10 px-3 py-2.5"><input type="checkbox" aria-label="Select all shown" checked={allPicked} disabled={!canEdit} onChange={() => setPicked(allPicked ? new Set() : new Set(visible.map((s) => s.id)))} /></th>
              <th className="px-3 py-2.5 font-semibold">Student</th><th className="px-3 py-2.5 font-semibold">Section</th>
              <th className="px-3 py-2.5 font-semibold">Intense</th><th className="px-3 py-2.5 font-semibold">Deep &amp; Intense</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((s) => (
              <tr key={s.id}>
                <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Select ${s.full_name}`} checked={picked.has(s.id)} disabled={!canEdit} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} /></td>
                <td className="px-3 py-2.5"><p className="font-semibold text-slate-800">{s.full_name}</p><p className="text-xs text-slate-400">{s.specialization || "Domain not set"}</p></td>
                <td className="px-3 py-2.5 text-slate-600">{s.section ?? "Not set"}</td>
                <td className="px-3 py-2.5">{toggle(s, "video_intense_allowed")}</td>
                <td className="px-3 py-2.5">{toggle(s, "video_deep_allowed")}</td>
              </tr>
            ))}
            {!visible.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">{loading ? "Loading students…" : "No students match."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">Every video interview is recorded with the student&apos;s consent, kept for {RECORDING_DAYS} days and then deleted automatically. The analysis stays in the report.{!canEdit && " You have view-only access to this setting."}</p>
    </section>
  );
}
