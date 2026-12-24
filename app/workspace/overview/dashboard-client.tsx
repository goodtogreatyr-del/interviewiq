"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, Copy, Download, Search } from "lucide-react";
import {
  batchesOf, domainsOf, DURATIONS, durationBand, givenIds, KINDS, latestAverage, matches, scopeTo, sectionName, sectionRows, sortSections, splitStudents, trackScores,
  type DashData, type DashInterview, type Kind,
} from "@/lib/dashboard";
import { MODE_LABELS } from "@/lib/interviews/modes";
import { dayText, durationText, timeText } from "@/lib/reports";

const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";
const head = "border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-600";
const cell = "border-b border-slate-100 px-3 py-2.5 text-sm text-slate-700";
const tint = (v: number) => (v >= 70 ? "bg-emerald-100 text-emerald-900" : v >= 60 ? "bg-amber-100 text-amber-900" : "bg-rose-100 text-rose-900");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`;

function Score({ avg, n }: { avg: number | null; n: number }) {
  if (avg === null) return <span className="block rounded-lg bg-slate-50 py-2 text-center text-xs text-slate-400">No score</span>;
  return <span className={`block rounded-lg py-1.5 text-center ${tint(avg)}`}><b className="text-sm">{avg}</b><span className="block text-[11px] opacity-80">{n} {n === 1 ? "student" : "students"}</span></span>;
}
function Count({ given, total }: { given: number; total: number }) {
  return <span className="block min-w-[84px]"><span className="text-sm"><b className="text-slate-900">{given}</b> of {total}</span><span className="mt-1 block h-1.5 rounded-full bg-slate-100"><span className="block h-1.5 rounded-full bg-indigo-500" style={{ width: `${pct(given, total)}%` }} /></span></span>;
}

type GroupBy = "date" | "type" | "domain" | "duration" | "section" | "student";
const GROUPS: Array<{ id: GroupBy; label: string }> = [
  { id: "date", label: "Date" }, { id: "type", label: "HR or Domain" }, { id: "domain", label: "Domain" }, { id: "duration", label: "Duration" }, { id: "section", label: "Section" }, { id: "student", label: "Student" },
];

export default function DashboardClient({ data }: { data: DashData }) {
  const [batch, setBatch] = useState("");
  const [section, setSection] = useState("");
  const [kind, setKind] = useState<Kind>("any");
  const [allPending, setAllPending] = useState(false);
  const [copied, setCopied] = useState("");
  const [detailKind, setDetailKind] = useState<Kind>("any");
  const [groupBy, setGroupBy] = useState<GroupBy>("date");
  const [search, setSearch] = useState("");
  const [groupsShown, setGroupsShown] = useState(10);

  const batches = useMemo(() => batchesOf(data), [data]);
  const sections = useMemo(() => sortSections(scopeTo(data, batch, "").students.map((s) => s.section)), [data, batch]);
  const scoped = useMemo(() => scopeTo(data, batch, section), [data, batch, section]);
  const rows = useMemo(() => sectionRows(scoped), [scoped]);
  const total = scoped.students.length;
  const { given, pending } = useMemo(() => splitStudents(scoped, kind), [scoped, kind]);
  const domains = useMemo(() => domainsOf(scoped.interviews), [scoped]);
  const scopedSections = useMemo(() => sortSections(scoped.students.map((s) => s.section)), [scoped]);
  const people = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data]);
  const kindLabel = KINDS.find((k) => k.id === kind)!.label;
  const demo = data.students.filter((s) => /\(demo\)/i.test(s.name)).length;
  const unset = data.students.filter((s) => s.section === "Not set").length;

  const link = (params: Record<string, string>) => `/api/reports/placement-export?${new URLSearchParams({ ...(batch && { batch }), ...(section && { section }), ...params })}`;

  async function copyEmails() {
    try {
      await navigator.clipboard.writeText(pending.map((s) => s.email).filter(Boolean).join(", "));
      setCopied(`${pending.length} email addresses copied`);
    } catch {
      setCopied("Copying was blocked by the browser. Use the download instead.");
    }
    window.setTimeout(() => setCopied(""), 4000);
  }

  const groups = useMemo(() => {
    const words = search.trim().toLowerCase();
    const keyOf = (i: DashInterview) => {
      const s = people.get(i.student);
      if (groupBy === "date") return dayText(i.date) + " " + new Date(i.date).toLocaleDateString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" });
      if (groupBy === "type") return i.type === "HR" ? "HR interviews" : "Domain interviews";
      if (groupBy === "domain") return i.domain ?? "HR interviews (no domain)";
      if (groupBy === "duration") return durationBand(i.seconds);
      if (groupBy === "section") return `${s?.batch ?? ""} · ${sectionName(s?.section ?? "Not set")}`;
      return s?.name ?? "Student";
    };
    const map = new Map<string, DashInterview[]>();
    for (const i of scoped.interviews) {
      if (!matches(i, detailKind)) continue;
      const s = people.get(i.student);
      if (words && !`${s?.name} ${s?.email} ${i.domain ?? ""}`.toLowerCase().includes(words)) continue;
      const key = keyOf(i);
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    const list = [...map.entries()].map(([name, items]) => ({ name, items }));
    if (groupBy === "date") return list; // already newest first
    if (groupBy === "duration") return list.sort((a, b) => DURATIONS.indexOf(a.name) - DURATIONS.indexOf(b.name));
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [scoped, detailKind, groupBy, search, people]);

  if (!data.students.length) return <p className={`${card} p-10 text-center text-sm text-slate-600`}>No students have enrolled yet. Invite them from the <Link href="/workspace/students" className="font-semibold text-indigo-600">Students</Link> page.</p>;

  return (
    <div className="space-y-6">
      {(demo > 0 || unset > 0) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          {demo > 0 && <p><b>{demo} of {data.students.length} students are demo records</b> (their names end in “(Demo)”), and they are counted below.</p>}
          {unset > 0 && <p><b>{unset} students have no section yet</b>, so they appear as “Section not set”. <Link href="/workspace/students" className="font-semibold underline">Set sections in Students</Link></p>}
        </div>
      )}

      <div className={`${card} flex flex-wrap items-center gap-x-6 gap-y-3 p-4`}>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">Batch
          <select value={batch} onChange={(e) => { setBatch(e.target.value); setSection(""); }} className="max-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"><option value="">All batches</option>{batches.map((b) => <option key={b}>{b}</option>)}</select>
        </label>
        <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-slate-700">Section</span>
          {["", ...sections].map((s) => <button key={s || "all"} type="button" aria-pressed={section === s} onClick={() => setSection(s)} className={chip(section === s)}>{s === "" ? "All" : s}</button>)}
        </div>
      </div>

      {/* 1. how many, and who is still missing */}
      <section className={`${card} p-4 sm:p-6`} aria-labelledby="count-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="count-title" className="text-lg font-bold text-slate-900">Who has given an interview</h2><p className="mt-1 text-sm text-slate-500">Out of {total} {total === 1 ? "student" : "students"}. Pick a card to see who is still missing.</p></div>
          <a href={link({ kind: "any", status: "all" })} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} /> Download all students</a>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {KINDS.map((k) => {
            const n = givenIds(scoped, k.id).size;
            return (
              <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setAllPending(false); }} className={`rounded-2xl border p-4 text-left transition ${kind === k.id ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-100" : "border-slate-200 hover:border-slate-400"}`}>
                <span className="block text-sm font-semibold text-slate-700">{k.label}</span>
                <span className="mt-2 block text-3xl font-bold text-slate-900">{n}<span className="text-base font-medium text-slate-500"> of {total}</span></span>
                <span className="mt-2 block h-2 rounded-full bg-slate-200"><span className="block h-2 rounded-full bg-indigo-600" style={{ width: `${pct(n, total)}%` }} /></span>
                <span className="mt-2 block text-xs text-slate-500">{pct(n, total)}% given · {total - n} left</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 space-y-6">
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Batch and section count</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-separate border-spacing-0">
                <thead><tr><th className={`${head} sticky left-0 z-10 min-w-[150px]`}>Batch and section</th><th className={head}>Students</th>{KINDS.map((k) => <th key={k.id} className={`${head} whitespace-nowrap`}>{k.label.replace(" interview", "")}</th>)}<th className={head}>Not given</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={`${r.batch}|${r.section}`} className={r.section === null ? "font-semibold" : ""}>
                    <th scope="row" className={`${cell} sticky left-0 z-10 text-left ${r.section === null ? "bg-slate-50 font-bold text-slate-900" : "bg-white pl-6 font-medium"}`}>{r.section === null ? r.batch : sectionName(r.section)}</th>
                    <td className={`${cell} ${r.section === null ? "bg-slate-50" : ""}`}>{r.data.students.length}</td>
                    {KINDS.map((k) => <td key={k.id} className={`${cell} ${r.section === null ? "bg-slate-50" : ""} font-normal`}><Count given={givenIds(r.data, k.id).size} total={r.data.students.length} /></td>)}
                    <td className={`${cell} ${r.section === null ? "bg-slate-50" : ""}`}><a href={`/api/reports/placement-export?${new URLSearchParams({ batch: r.batch, ...(r.section !== null && { section: r.section }), kind: "any", status: "pending" })}`} title="Download the students who have not given any interview" className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-indigo-700 hover:underline"><Download size={14} /> {r.data.students.length - givenIds(r.data, "any").size}</a></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-slate-200 p-4">
            <h3 className="text-sm font-bold text-slate-900">{kindLabel}: {pending.length} not given yet</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={link({ kind, status: "pending" })} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"><Download size={14} /> Not given ({pending.length})</a>
              <a href={link({ kind, status: "given" })} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Download size={14} /> Given ({given.length})</a>
              {pending.length > 0 && <button type="button" onClick={() => void copyEmails()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Copy size={14} /> Copy their emails</button>}
            </div>
            {copied && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700">{copied}</p>}
            {pending.length === 0 ? <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Every student here has given this interview.</p> : (
              <ul className="mt-3 grid max-h-72 gap-x-6 overflow-y-auto sm:grid-cols-2 xl:grid-cols-4">
                {pending.slice(0, allPending ? undefined : 8).map((s) => <li key={s.id} className="min-w-0 border-b border-slate-100 py-2"><p className="text-sm font-semibold text-slate-800">{s.name}</p><p className="truncate text-xs text-slate-500">{sectionName(s.section)} · {s.email}</p></li>)}
              </ul>
            )}
            {pending.length > 8 && !allPending && <button type="button" onClick={() => setAllPending(true)} className="mt-2 text-xs font-semibold text-indigo-700">Show all {pending.length}</button>}
          </div>
        </div>
      </section>

      {/* 2. scores: section, then domain */}
      <section className={`${card} p-4 sm:p-6`} aria-labelledby="score-title">
        <h2 id="score-title" className="text-lg font-bold text-slate-900">Scores</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">Average out of 100, counting each student&apos;s latest scored interview once. HR and Domain ask different questions, so they are never added together.</p>
        <div className="mt-5 grid gap-6 xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Section wise</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-separate border-spacing-0">
                <thead><tr><th className={`${head} sticky left-0 z-10 min-w-[150px]`}>Batch and section</th>{["HR", "Domain", "On camera"].map((t) => <th key={t} className={`${head} min-w-[96px] text-center`}>{t}</th>)}</tr></thead>
                <tbody>{rows.map((r) => { const s = trackScores(r.data.interviews); return (
                  <tr key={`${r.batch}|${r.section}`}>
                    <th scope="row" className={`${cell} sticky left-0 z-10 text-left ${r.section === null ? "bg-slate-50 font-bold text-slate-900" : "bg-white pl-6 font-medium"}`}>{r.section === null ? r.batch : sectionName(r.section)}</th>
                    {[s.hr, s.domain, s.camera].map((v, i) => <td key={i} className={`${cell} p-1.5 ${r.section === null ? "bg-slate-50" : ""}`}><Score {...v} /></td>)}
                  </tr>
                ); })}</tbody>
              </table>
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Domain wise, for the domain of the interview</h3>
            {domains.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No Domain interviews here yet.</p> : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-separate border-spacing-0">
                  <thead><tr><th className={`${head} sticky left-0 z-10 min-w-[150px]`}>Domain</th><th className={head}>Interviews</th><th className={`${head} min-w-[96px] text-center`}>Score</th>{scopedSections.length > 1 && scopedSections.map((s) => <th key={s} className={`${head} min-w-[96px] text-center`}>{sectionName(s)}</th>)}</tr></thead>
                  <tbody>{domains.map((d) => { const list = scoped.interviews.filter((i) => i.type === "DOMAIN" && i.domain === d); return (
                    <tr key={d}>
                      <th scope="row" className={`${cell} sticky left-0 z-10 bg-white text-left font-semibold text-slate-900`}>{d}</th>
                      <td className={cell}>{list.length}</td>
                      <td className={`${cell} p-1.5`}><Score {...latestAverage(list, (i) => i.score)} /></td>
                      {scopedSections.length > 1 && scopedSections.map((s) => <td key={s} className={`${cell} p-1.5`}><Score {...latestAverage(list.filter((i) => people.get(i.student)?.section === s), (i) => i.score)} /></td>)}
                    </tr>
                  ); })}</tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600"><span><b className="text-emerald-700">70 and above</b> strong</span><span><b className="text-amber-700">60 to 69</b> okay</span><span><b className="text-rose-700">Below 60</b> needs work</span></p>
      </section>

      {/* 3. every interview, stacked the way the reader wants */}
      <section className={`${card} p-4 sm:p-6`} aria-labelledby="detail-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="detail-title" className="text-lg font-bold text-slate-900">Interviews in detail</h2><p className="mt-1 text-sm text-slate-500">Choose how to stack them, then open a group. Click a student for the full report and video.</p></div>
          <a href={link({ report: "interviews", kind: detailKind })} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} /> Download interviews</a>
        </div>
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2"><span className="w-20 text-xs font-semibold text-slate-600">Stack by</span>{GROUPS.map((g) => <button key={g.id} type="button" aria-pressed={groupBy === g.id} onClick={() => { setGroupBy(g.id); setGroupsShown(10); }} className={chip(groupBy === g.id)}>{g.label}</button>)}</div>
          <div className="flex flex-wrap items-center gap-2"><span className="w-20 text-xs font-semibold text-slate-600">Show</span>{KINDS.map((k) => <button key={k.id} type="button" aria-pressed={detailKind === k.id} onClick={() => setDetailKind(k.id)} className={chip(detailKind === k.id)}>{k.id === "any" ? "All" : k.label.replace(" interview", "")}</button>)}
            <label className="relative ml-auto w-full sm:w-64"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Student or domain" aria-label="Search interviews" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" /></label>
          </div>
        </div>
        <div className="mt-5 space-y-2">
          {groups.slice(0, groupsShown).map((g, index) => <Group key={`${groupBy}|${detailKind}|${g.name}`} name={g.name} items={g.items} people={people} startOpen={index === 0} />)}
          {!groups.length && <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-600">No interviews match.</p>}
        </div>
        {groups.length > groupsShown && <button type="button" onClick={() => setGroupsShown((n) => n + 20)} className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Show more ({groups.length - groupsShown} left)</button>}
      </section>
    </div>
  );
}

function Group({ name, items, people, startOpen }: { name: string; items: DashInterview[]; people: Map<string, DashData["students"][number]>; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [shown, setShown] = useState(25);
  const s = trackScores(items);
  const facts = [`${items.length} ${items.length === 1 ? "interview" : "interviews"}`, s.hr.avg !== null && `HR ${s.hr.avg}`, s.domain.avg !== null && `Domain ${s.domain.avg}`, s.camera.avg !== null && `On camera ${s.camera.avg}`].filter(Boolean);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 bg-slate-50 px-4 py-3 text-left hover:bg-slate-100">
        <b className="text-sm text-slate-900">{name}</b><span className="text-xs text-slate-600">{facts.join(" · ")}</span><ChevronDown size={17} className={`ml-auto text-slate-500 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-separate border-spacing-0">
            <thead><tr>{["Student", "Section", "Date", "Interview", "Domain", "Mode", "Duration", "Score", "On camera"].map((t, i) => <th key={t} className={`${head} ${i === 0 ? "sticky left-0 z-10" : ""}`}>{t}</th>)}</tr></thead>
            <tbody>{items.slice(0, shown).map((i) => { const p = people.get(i.student); return (
              <tr key={i.id}>
                <td className={`${cell} sticky left-0 z-10 bg-white`}><Link href={`/workspace/reports?student=${i.student}&interview=${i.id}`} className="font-semibold text-indigo-700 hover:underline">{p?.name ?? "Student"}</Link></td>
                <td className={`${cell} whitespace-nowrap`}>{p?.section ?? "Not set"}</td>
                <td className={`${cell} whitespace-nowrap`}>{dayText(i.date)}, {timeText(i.date)}</td>
                <td className={cell}>{i.type === "HR" ? "HR" : "Domain"}</td>
                <td className={cell}>{i.domain ?? "–"}</td>
                <td className={cell}>{MODE_LABELS[i.mode] ?? i.mode}</td>
                <td className={`${cell} whitespace-nowrap`}>{durationText(i.seconds)}</td>
                <td className={cell}>{i.score === null ? <span className="text-xs text-slate-500">Not assessed</span> : <b className={`rounded-md px-2 py-1 ${tint(i.score)}`}>{i.score}</b>}</td>
                <td className={cell}>{i.camera === null ? "–" : <b className={`rounded-md px-2 py-1 ${tint(i.camera)}`}>{i.camera}</b>}</td>
              </tr>
            ); })}</tbody>
          </table>
          {items.length > shown && <button type="button" onClick={() => setShown((n) => n + 50)} className="m-3 text-xs font-semibold text-indigo-700">Show more ({items.length - shown} left)</button>}
        </div>
      )}
    </div>
  );
}
