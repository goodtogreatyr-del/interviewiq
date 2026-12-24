"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Plus, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";

type Batch = { id: string; name: string; start_year: number | null; end_year: number | null };
type Student = {
  id: string;
  full_name: string;
  email: string;
  specialization: string | null;
  section: string | null;
  admission_year: number | null;
  batch_id: string | null;
  created_at: string;
};
type Staff = { staff_user_id: string; staff_email: string | null; assigned_batch_ids: string[] };

const PAGE_SIZE = 25;

export default function StudentDirectoryClient({
  collegeId,
  role,
  initialBatches,
  canManage,
}: {
  collegeId: string;
  role: string;
  initialBatches: Batch[];
  canManage: boolean;
}) {
  const [batches, setBatches] = useState<Batch[]>(initialBatches);
  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const [studentSavingId, setStudentSavingId] = useState("");
  const [batchName, setBatchName] = useState("");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [batchError, setBatchError] = useState("");
  const [batchNotice, setBatchNotice] = useState("");
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [selectedStaffBatchId, setSelectedStaffBatchId] = useState("");
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffNotice, setStaffNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadStudents() {
      setLoading(true);
      setLoadError("");
      const supabase = createClient();
      let query = supabase
        .from("student_profiles")
        .select("id, full_name, email, specialization, section, admission_year, batch_id, created_at", { count: "exact" })
        .eq("college_id", collegeId)
        .order("full_name", { ascending: true })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

      if (search.trim()) query = query.ilike("full_name", `%${search.trim()}%`);
      if (specialization.trim()) query = query.ilike("specialization", `%${specialization.trim()}%`);
      if (sectionFilter !== "all") query = sectionFilter === "none" ? query.is("section", null) : query.eq("section", sectionFilter);
      if (batchFilter === "unassigned") query = query.is("batch_id", null);
      else if (batchFilter !== "all") query = query.eq("batch_id", batchFilter);

      const { data, count, error } = await query;
      if (cancelled) return;
      if (error) {
        setStudents([]);
        setTotal(0);
        setLoadError("The student directory could not be loaded. Please refresh and try again.");
      } else {
        setStudents((data ?? []) as Student[]);
        setTotal(count ?? 0);
      }
      setLoading(false);
    }

    void loadStudents();
    return () => { cancelled = true; };
  }, [collegeId, page, search, specialization, sectionFilter, batchFilter, reloadVersion]);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;

    async function loadStaff() {
      setStaffLoading(true);
      setStaffError("");
      const supabase = createClient();
      const { data, error } = await supabase.rpc("list_college_placement_staff", { p_college_id: collegeId });
      if (cancelled) return;
      if (error) {
        setStaff([]);
        setStaffError("Placement staff assignments could not be loaded. Verify the administrator permissions and migration 022.");
      } else {
        const rows = (data ?? []) as Staff[];
        setStaff(rows);
        setSelectedStaffId((current) => current || rows[0]?.staff_user_id || "");
      }
      setStaffLoading(false);
    }

    void loadStaff();
    return () => { cancelled = true; };
  }, [collegeId, canManage, reloadVersion]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const batchNameById = new Map(batches.map((batch) => [batch.id, batch.name]));

  async function refreshStaff() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("list_college_placement_staff", { p_college_id: collegeId });
    if (error) {
      setStaffError("Placement staff assignments could not be refreshed. Please reload the page.");
      return false;
    }
    const rows = (data ?? []) as Staff[];
    setStaff(rows);
    if (!rows.some((item) => item.staff_user_id === selectedStaffId)) {
      setSelectedStaffId(rows[0]?.staff_user_id ?? "");
    }
    return true;
  }

  async function handleCreateBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingBatch(true);
    setBatchError("");
    setBatchNotice("");

    const start = startYear.trim() ? Number(startYear) : null;
    const end = endYear.trim() ? Number(endYear) : null;
    if ((start === null) !== (end === null) || (start !== null && (!Number.isInteger(start) || !Number.isInteger(end) || start < 2000 || end! > 2200 || end! < start))) {
      setBatchError("Enter a valid start and end year, or leave both blank.");
      setCreatingBatch(false);
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase.rpc("create_college_batch", {
      p_college_id: collegeId,
      p_name: batchName.trim(),
      p_start_year: start,
      p_end_year: end,
    });

    if (error) {
      setBatchError(error.message.includes("college_batches_college_name_key")
        ? "A batch with this name already exists in this college."
        : "The batch could not be created. Check the details and try again.");
      setCreatingBatch(false);
      return;
    }

    const { data: refreshedBatches, error: refreshError } = await supabase
      .from("college_batches")
      .select("id, name, start_year, end_year")
      .eq("college_id", collegeId)
      .order("start_year", { ascending: false, nullsFirst: false })
      .order("name");

    if (refreshError) {
      setBatchError("The batch was created, but the list could not be refreshed. Reload this page before creating it again.");
    } else {
      setBatches((refreshedBatches ?? []) as Batch[]);
      setBatchName("");
      setStartYear("");
      setEndYear("");
      setBatchNotice("Batch created. You can now assign students and placement staff.");
    }
    setCreatingBatch(false);
    setReloadVersion((value) => value + 1);
    void data;
  }

  async function handleStudentBatchChange(studentId: string, nextBatchId: string) {
    setStudentSavingId(studentId);
    setBatchError("");
    setBatchNotice("");
    const supabase = createClient();
    const { error } = await supabase.rpc("set_student_batch", {
      p_college_id: collegeId,
      p_student_id: studentId,
      p_batch_id: nextBatchId || null,
    });

    if (error) {
      setBatchError("Student batch assignment failed. Only a college administrator or placement head can change it.");
    } else {
      setStudents((current) => current.map((student) =>
        student.id === studentId ? { ...student, batch_id: nextBatchId || null } : student
      ));
      setBatchNotice("Student batch assignment saved.");
      setReloadVersion((value) => value + 1);
    }
    setStudentSavingId("");
  }

  // Section is collected at activation; this lets an admin or placement head fill it in for older records.
  async function handleStudentSectionChange(studentId: string, nextSection: string) {
    setStudentSavingId(studentId);
    setBatchError("");
    setBatchNotice("");
    const supabase = createClient();
    const { error } = await supabase.rpc("set_student_section", { p_student_id: studentId, p_section: nextSection || null });
    if (error) {
      setBatchError("Section could not be saved. Only a college administrator or placement head can change it.");
    } else {
      setStudents((current) => current.map((student) => (student.id === studentId ? { ...student, section: nextSection || null } : student)));
      setBatchNotice("Section saved.");
    }
    setStudentSavingId("");
  }

  async function handleStaffAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStaffId || !selectedStaffBatchId) return;
    setStaffSaving(true);
    setStaffNotice("");
    setStaffError("");
    const supabase = createClient();
    const { error } = await supabase.rpc("set_staff_batch_assignment", {
      p_college_id: collegeId,
      p_staff_user_id: selectedStaffId,
      p_batch_id: selectedStaffBatchId,
      p_assigned: true,
    });

    if (error) {
      setStaffError("The assignment could not be saved. Confirm this user has the placement_staff role in this college.");
    } else {
      setStaffNotice("Placement staff assignment saved.");
      await refreshStaff();
    }
    setStaffSaving(false);
  }

  async function handleRemoveStaffAssignment(staffUserId: string, batchId: string) {
    setStaffSaving(true);
    setStaffNotice("");
    setStaffError("");
    const supabase = createClient();
    const { error } = await supabase.rpc("set_staff_batch_assignment", {
      p_college_id: collegeId,
      p_staff_user_id: staffUserId,
      p_batch_id: batchId,
      p_assigned: false,
    });

    if (error) {
      setStaffError("The staff assignment could not be removed. Please refresh and try again.");
    } else {
      setStaffNotice("Placement staff assignment removed.");
      await refreshStaff();
    }
    setStaffSaving(false);
  }

  return <div className="space-y-6">
    {canManage && <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Users size={18}/></span><h2 className="text-lg font-bold text-slate-900">Batch management</h2></div><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Create academic cohorts before assigning students or placement staff. Students are never assigned to a guessed batch.</p></div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{batches.length} configured</span>
      </div>
      <form onSubmit={handleCreateBatch} className="mt-5 grid gap-3 md:grid-cols-[1.5fr_1fr_1fr_auto]">
        <div><label htmlFor="batch-name" className="text-xs font-semibold text-slate-600">Batch name</label><input id="batch-name" required minLength={2} maxLength={80} value={batchName} onChange={(event) => setBatchName(event.target.value)} placeholder="MBA 2026–2028" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></div>
        <div><label htmlFor="batch-start" className="text-xs font-semibold text-slate-600">Start year</label><input id="batch-start" type="number" min={2000} max={2200} value={startYear} onChange={(event) => setStartYear(event.target.value)} placeholder="2026" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></div>
        <div><label htmlFor="batch-end" className="text-xs font-semibold text-slate-600">End year</label><input id="batch-end" type="number" min={2000} max={2200} value={endYear} onChange={(event) => setEndYear(event.target.value)} placeholder="2028" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></div>
        <div className="flex items-end"><button disabled={creatingBatch || !batchName.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"><Plus size={16}/>{creatingBatch ? "Creating..." : "Create batch"}</button></div>
      </form>
      {batchError && <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0"/>{batchError}</p>}
      {batchNotice && <p role="status" className="mt-3 flex items-start gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} className="mt-0.5 shrink-0"/>{batchNotice}</p>}
      {batches.length > 0 && <div className="mt-5 flex flex-wrap gap-2">{batches.map((batch) => <span key={batch.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">{batch.name}{batch.start_year && batch.end_year ? ` · ${batch.start_year}–${batch.end_year}` : ""}</span>)}</div>}
    </section>}

    {canManage && <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><ShieldCheck size={18}/></span><h2 className="text-lg font-bold text-slate-900">Placement staff access</h2></div><p className="mt-2 text-sm leading-6 text-slate-500">Grant staff access only to the batches they are responsible for. Their directory, interview, and report visibility follows these assignments.</p></div><span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{staff.length} staff accounts</span></div>
      {staffLoading ? <p className="mt-5 text-sm text-slate-500">Loading placement staff...</p> : staffError ? <p role="alert" className="mt-5 text-sm text-rose-700">{staffError}</p> : staff.length === 0 ? <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No placement staff accounts are enrolled in this college yet. A college administrator must first provision a staff membership before batch access can be assigned.</div> : <>
        <form onSubmit={handleStaffAssignment} className="mt-5 grid gap-3 md:grid-cols-[1.3fr_1fr_auto]">
          <div><label htmlFor="staff-user" className="text-xs font-semibold text-slate-600">Placement staff member</label><select id="staff-user" value={selectedStaffId} onChange={(event) => setSelectedStaffId(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm">{staff.map((person) => <option key={person.staff_user_id} value={person.staff_user_id}>{person.staff_email || person.staff_user_id}</option>)}</select></div>
          <div><label htmlFor="staff-batch" className="text-xs font-semibold text-slate-600">Batch to assign</label><select id="staff-batch" required value={selectedStaffBatchId} onChange={(event) => setSelectedStaffBatchId(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="">Select a batch</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></div>
          <div className="flex items-end"><button disabled={staffSaving || !selectedStaffId || !selectedStaffBatchId || batches.length === 0} className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{staffSaving ? "Saving..." : "Assign batch"}</button></div>
        </form>
        <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {staff.map((person) => <div key={person.staff_user_id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-4"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{person.staff_email || "Staff account"}</p><div className="mt-2 flex flex-wrap gap-2">{person.assigned_batch_ids.length ? person.assigned_batch_ids.map((batchId) => <span key={batchId} className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700">{batchNameById.get(batchId) || "Assigned batch"}<button type="button" disabled={staffSaving} onClick={() => void handleRemoveStaffAssignment(person.staff_user_id, batchId)} aria-label={`Remove ${person.staff_email || "staff"} from ${batchNameById.get(batchId) || "batch"}`} className="font-bold text-indigo-500 hover:text-rose-600 disabled:opacity-50">×</button></span>) : <span className="text-xs text-slate-400">No batch access assigned</span>}</div></div></div>)}
        </div>
      </>}
      {staffNotice && <p role="status" className="mt-3 text-sm text-emerald-700">{staffNotice}</p>}
      {staffError && <p role="alert" className="mt-3 text-sm text-rose-700">{staffError}</p>}
    </section>}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-5 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Enrolled students</h2><p className="mt-1 text-sm text-slate-500">{total.toLocaleString()} authorized records · page size {PAGE_SIZE}</p></div><button type="button" onClick={() => setReloadVersion((value) => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><RefreshCw size={14}/> Refresh</button></div>
        <div className="mt-5 grid gap-3 md:grid-cols-[1.4fr_1fr_0.7fr_1fr]">
          <div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><label htmlFor="student-search" className="sr-only">Search student name</label><input id="student-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search student name" className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"/></div>
          <div><label htmlFor="specialization-filter" className="sr-only">Filter by domain</label><input id="specialization-filter" value={specialization} onChange={(event) => { setSpecialization(event.target.value); setPage(1); }} placeholder="Filter domain" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/></div>
          <div><label htmlFor="section-filter" className="sr-only">Filter by section</label><select id="section-filter" value={sectionFilter} onChange={(event) => { setSectionFilter(event.target.value); setPage(1); }} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"><option value="all">All sections</option><option value="A">Section A</option><option value="B">Section B</option><option value="IB">Section IB</option><option value="none">Section not set</option></select></div>
          <div><label htmlFor="batch-filter" className="sr-only">Filter by batch</label><select id="batch-filter" value={batchFilter} onChange={(event) => { setBatchFilter(event.target.value); setPage(1); }} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"><option value="all">All students</option>{canManage && <option value="unassigned">Without a batch</option>}{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}</select></div>
        </div>
      </div>
      {loadError && <div role="alert" className="flex items-start gap-2 border-b border-rose-100 bg-rose-50 px-5 py-4 text-sm text-rose-700"><AlertCircle size={17} className="mt-0.5 shrink-0"/>{loadError}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3 font-semibold md:px-6">Student</th><th className="px-4 py-3 font-semibold">Domain</th><th className="px-4 py-3 font-semibold">Section</th><th className="px-4 py-3 font-semibold">Admission year</th><th className="px-4 py-3 font-semibold">Batch</th><th className="px-5 py-3 font-semibold md:px-6">Enrolled</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? <tr><td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-500">Loading authorized student records...</td></tr>
              : students.length === 0 ? <tr><td colSpan={6} className="px-6 py-12 text-center"><p className="font-semibold text-slate-700">No students found</p><p className="mt-1 text-sm text-slate-500">{role === "placement_staff" ? "No students match these filters. Try changing the filters." : "Try changing the filters or invite students from the administrator workspace."}</p></td></tr>
              : students.map((student) => <tr key={student.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-4 md:px-6"><p className="font-semibold text-slate-800">{student.full_name}</p><p className="mt-1 text-xs text-slate-400">{student.email}</p><a href={`/workspace/reports?student=${student.id}`} className="mt-1 inline-block text-xs font-semibold text-indigo-600 hover:underline">View reports</a></td>
                <td className="px-4 py-4 text-slate-600">{student.specialization || "Not specified"}</td>
                <td className="px-4 py-4">{canManage ? <select aria-label={`Set section for ${student.full_name}`} value={student.section ?? ""} disabled={studentSavingId === student.id} onChange={(event) => void handleStudentSectionChange(student.id, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 disabled:opacity-60"><option value="">Not set</option><option value="A">A</option><option value="B">B</option><option value="IB">IB</option></select> : student.section ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{student.section}</span> : <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-4 text-slate-600">{student.admission_year ?? "—"}</td>
                <td className="px-4 py-4">{canManage ? <select aria-label={`Assign batch for ${student.full_name}`} value={student.batch_id ?? ""} disabled={studentSavingId === student.id || batches.length === 0} onChange={(event) => void handleStudentBatchChange(student.id, event.target.value)} className="max-w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 disabled:opacity-60"><option value="">No batch</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}</select> : <span className="text-slate-600">{student.batch_id ? batchNameById.get(student.batch_id) || "Assigned batch" : "—"}</span>}</td>
                <td className="px-5 py-4 text-xs text-slate-500 md:px-6">{new Date(student.created_at).toLocaleDateString()}</td>
              </tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 md:px-6">
        <p className="text-xs text-slate-500">Showing {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()}</p>
        <div className="flex items-center gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"><ChevronLeft size={14}/> Previous</button><span className="min-w-20 text-center text-xs font-semibold text-slate-600">Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages || loading} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40">Next <ChevronRight size={14}/></button></div>
      </div>
      <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 md:px-6"><p className="text-xs leading-5 text-slate-500">Student records and assessment reports are only available according to your active college role and batch assignments. Search results are filtered by the database's row-level security policies.</p></div>
    </section>
  </div>;
}
