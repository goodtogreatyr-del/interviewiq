"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Student = { id: string; full_name: string; extra_hr_interviews: number; extra_domain_interviews: number };

// When a student runs out of practice interviews, an admin or placement head tops them up here.
// The limit itself stays per college; this only adds extra attempts for one student.
export default function GrantExtra({ collegeId }: { collegeId: string }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [track, setTrack] = useState("HR");
  const [count, setCount] = useState("2");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    void supabase
      .from("student_profiles")
      .select("id, full_name, extra_hr_interviews, extra_domain_interviews")
      .eq("college_id", collegeId)
      .order("full_name")
      .limit(500)
      .then(({ data }) => setStudents((data ?? []) as Student[]));
  }, [collegeId]);

  const selected = students.find((s) => s.id === studentId);

  async function save() {
    if (!studentId) { setNote("Choose a student first."); return; }
    setBusy(true);
    setNote("");
    const supabase = createClient();
    const { error } = await supabase.rpc("grant_extra_interviews", { p_student_id: studentId, p_track: track, p_count: Number(count) });
    if (error) {
      setNote("Could not save. Only a college admin or placement head can grant extra interviews.");
    } else {
      setNote(`Saved. ${selected?.full_name ?? "The student"} now has ${count} extra ${track === "HR" ? "HR" : "Domain"} interviews.`);
      setStudents((current) => current.map((s) => (s.id === studentId ? { ...s, [track === "HR" ? "extra_hr_interviews" : "extra_domain_interviews"]: Number(count) } : s)));
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-semibold text-slate-800">Give one student extra interviews</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1.6fr_1fr_0.8fr_auto]">
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">Choose a student</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
        <select value={track} onChange={(e) => setTrack(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="HR">HR interviews</option>
          <option value="DOMAIN">Domain interviews</option>
        </select>
        <select value={count} onChange={(e) => setCount(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          {["0", "1", "2", "3", "5", "10"].map((n) => <option key={n} value={n}>+{n}</option>)}
        </select>
        <button onClick={() => void save()} disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
      </div>
      {selected && <p className="mt-2 text-xs text-slate-500">Currently: +{selected.extra_hr_interviews} HR, +{selected.extra_domain_interviews} Domain. Saving replaces the value, it does not add to it.</p>}
      {note && <p className="mt-2 text-xs font-medium text-slate-700">{note}</p>}
    </div>
  );
}
