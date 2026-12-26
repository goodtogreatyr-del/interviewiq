"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import RoleInput from "./role-input";
import { LIVE_FLAG } from "./live-search";
import { clearPicked } from "@/lib/jobs/selection";
import { FIELD_NAMES, PORTAL_NAMES, REGULAR_PORTALS, supportOf, type Facets } from "@/lib/jobs/board";

type Values = { q: string; company: string; days: string; sp: string; se: string; city: string; category: string; portal: string; exp: string; salary: string; sort: string };
const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const label = "block text-xs font-semibold text-slate-600";

function Experience({ value }: { value: string }) {
  const known = ["", "0", "1", "2", "3", "4", "5"];
  return (
    <label className={label}>Your experience
      <select name="exp" defaultValue={value} className={field}><option value="">Any</option><option value="0">Fresher</option><option value="1">1 year</option>{["2", "3", "4", "5"].map((y) => <option key={y} value={y}>{y} years</option>)}{!known.includes(value) && <option value={value}>{value} years</option>}</select>
    </label>
  );
}
function Salary({ value }: { value: string }) {
  return <label className={label}>Salary at least<select name="salary" defaultValue={value} className={field}><option value="">Any</option>{[...new Set(["3", "5", "7", "10", "15", value])].filter(Boolean).map((v) => <option key={v} value={v}>{v} LPA</option>)}</select></label>;
}

// Between the search box and the filter box: the line that tells them apart.
export function Divider({ hot }: { hot: boolean }) {
  return (
    <div className="mt-5 flex items-center gap-3" role="separator" aria-label={hot ? "Below: posts already found" : "Below: jobs already found"}>
      <span className="h-px flex-1 bg-slate-300" />
      <span className="rounded-full border border-slate-300 bg-white px-3 py-1 text-center text-[11px] font-semibold text-slate-600">{hot ? "Posts already found are below · the box below only filters them, no new LinkedIn search" : "Jobs already found are below · the blue box only filters them, no new search on the portals"}</span>
      <span className="h-px flex-1 bg-slate-300" />
    </div>
  );
}

const orange = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100";
export type PastSearch = { role: string; city: string; at: string };
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

// 1) a new search on the portals. Only what the scrapers really filter on is here: role, city, company, portal,
// experience (Naukri and iimjobs) and how recent. Salary is left out: only Naukri takes it, and even Naukri keeps
// jobs that hide their salary, so it would look broken. Salary is in the blue box, on the jobs already found.
function PortalSearch({ values, facets, searched, past }: { values: Values; facets: Facets; searched: string[]; past: PastSearch[] }) {
  const [portal, setPortal] = useState(values.sp);
  const asksExp = portal !== "linkedin"; // LinkedIn job search has no experience filter any more
  return (
    <section className="mt-4 rounded-2xl border border-orange-200 bg-white p-4 shadow-soft md:p-5">
      <form method="get" action="/jobs" onSubmit={() => { clearPicked(); try { sessionStorage.setItem(LIVE_FLAG, "1"); } catch { /* the page then offers a button instead */ } }}>
        <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900"><span className="grid h-6 w-6 place-items-center rounded-full bg-orange-500 text-xs text-white">1</span> Find jobs on the portals <span className="font-normal text-slate-500">· searches Naukri, LinkedIn and iimjobs</span></p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={`${label} sm:col-span-2`}><span id="role-label">Which role are you looking for?</span><RoleInput value={values.q} searched={searched} className={orange} /></div>
          <label className={label}>City<input name="city" defaultValue={values.city} list="job-cities" placeholder="Any city in India" autoComplete="off" className={orange} /><datalist id="job-cities">{facets.cities.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className={label}>Company (optional)<input name="company" defaultValue={values.company} maxLength={40} placeholder="For example: HDFC" autoComplete="off" className={orange} /></label>
          <label className={label}>Job portal
            <select name="sp" value={portal} onChange={(e) => setPortal(e.target.value)} className={orange}><option value="">All portals</option>{REGULAR_PORTALS.map((p) => <option key={p} value={p}>{PORTAL_NAMES[p]}</option>)}</select>
          </label>
          {asksExp && <label className={label}>Your experience
            <select name="se" defaultValue={values.se} className={orange}><option value="">Any</option><option value="0">Fresher</option><option value="1">1 year</option>{["2", "3", "4", "5"].map((y) => <option key={y} value={y}>{y} years</option>)}</select>
          </label>}
          <label className={label}>Posted in<select name="days" defaultValue={values.days} className={orange}><option value="1">Last 24 hours</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option></select></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-600"><Search size={16} /> Search</button>
          <p className="flex-1 text-xs leading-5 text-slate-500">{portal === "linkedin" ? "LinkedIn is asked for the role, city, company and date. It has no experience filter." : "Every portal gets the role, city, company and date; Naukri and iimjobs also get your experience. A search done in the last 24 hours opens at once; after that only the days since the last search are fetched."}</p>
        </div>
      </form>
      {past.length > 0 && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">Already searched by students. Opens at once, no new search:</p>
          <div className="mt-2 flex flex-wrap gap-2">{past.map((x) => <Link key={`${x.role}|${x.city}`} href={`/jobs?${new URLSearchParams({ q: x.role, ...(x.city && { city: x.city }) }).toString()}`} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-orange-400">{x.role}{x.city && ` · ${x.city}`} <span className="text-slate-400">{ago(x.at)}</span></Link>)}</div>
        </div>
      )}
    </section>
  );
}

export default function JobFilters({ hot, hk, hq, facets, values, searched, past = [] }: { hot: boolean; hk: string; hq: string; facets: Facets; values: Values; searched: string[]; past?: PastSearch[] }) {
  const [portal, setPortal] = useState(values.portal);
  const can = supportOf(facets, portal);
  const name = PORTAL_NAMES[portal];
  const missing = portal ? [!can.experience && "experience", !can.salary && "salary"].filter(Boolean).join(" or ") : "";
  // "Clear filters" keeps the search itself: role, city, company and freshness
  const search = { q: values.q, city: values.city, company: values.company, days: values.days === "7" ? "" : values.days, sp: values.sp, se: values.se };
  const keep = new URLSearchParams(Object.entries(search).filter(([, v]) => v));
  const partial = !portal && REGULAR_PORTALS.some((p) => { const f = facets.portals[p]; return f && f.jobs > 0 && (f.experience < f.jobs || f.salary < f.jobs); });

  if (!hot) return (
    <>
      <PortalSearch values={values} facets={facets} searched={searched} past={past} />
      <Divider hot={false} />

      {/* 2) narrow down the jobs already found: no new search. The search above stays as it is. */}
      <form method="get" action="/jobs" onSubmit={() => clearPicked()} className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-soft md:p-5">
        {[...keep].map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900"><span className="grid h-6 w-6 place-items-center rounded-full bg-blue-600 text-xs text-white">2</span> Narrow down the jobs below <span className="font-normal text-slate-500">· filters the jobs already found, no new search</span></p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className={label}>Job portal
            <select name="portal" value={portal} onChange={(e) => setPortal(e.target.value)} className={field}><option value="">All portals</option>{REGULAR_PORTALS.map((p) => <option key={p} value={p}>{PORTAL_NAMES[p]}</option>)}</select>
          </label>
          <label className={label}>Field<select name="category" defaultValue={values.category} className={field}><option value="">All fields</option>{Object.entries(FIELD_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {can.experience && <Experience value={values.exp} />}
          {can.salary && <Salary value={values.salary} />}
          {can.salary && <label className={label}>Show first<select name="sort" defaultValue={values.sort} className={field}><option value="new">Newest</option><option value="salary">Highest salary</option></select></label>}
        </div>
        {(missing || partial) && (
          <p className="mt-3 text-xs leading-5 text-slate-500">{missing ? `Most ${name} jobs do not state ${missing}, so ${missing.includes(" or ") ? "those filters are" : "that filter is"} not shown.` : `If a job does not state experience or salary, that filter is ignored for it. The job still appears, marked “not mentioned”.`}</p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"><Search size={16} /> Apply filters</button>
          <Link href={`/jobs${keep.size ? `?${keep.toString()}` : ""}`} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Clear filters</Link>
        </div>
      </form>
    </>
  );

  return (
    <>
    {hot && <Divider hot />}
    <form method="get" action="/jobs" onSubmit={() => { if (!hot) clearPicked(); if (!hot) try { sessionStorage.setItem(LIVE_FLAG, "1"); } catch { /* the page then offers a button instead */ } }} className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
      {hot && <><input type="hidden" name="type" value="hot" />{hk && <input type="hidden" name="hk" value={hk} />}{hq && <input type="hidden" name="hq" value={hq} />}{values.city && <input type="hidden" name="city" value={values.city} />}</>}
      {hot && <p className="mb-3 text-sm font-bold text-slate-800">Narrow down the posts below</p>}
      <div className={`grid gap-3 sm:grid-cols-2 ${hot ? "lg:grid-cols-[2fr_1fr]" : "lg:grid-cols-4"}`}>
        {hot ? <label className={label}>Role, skill or company<input name="q" defaultValue={values.q} placeholder="For example: marketing or HDFC" className={field} /></label> : <div className={`${label} sm:col-span-2`}><span id="role-label">Which role are you looking for?</span><RoleInput value={values.q} searched={searched} className={field} /></div>}
        {!hot && <label className={label}>City<input name="city" defaultValue={values.city} list="job-cities" placeholder="Any city in India" autoComplete="off" className={field} /><datalist id="job-cities">{facets.cities.map((c) => <option key={c} value={c} />)}</datalist></label>}
        {!hot && <label className={label}>Job portal
          <select name="portal" value={portal} onChange={(e) => setPortal(e.target.value)} className={field}><option value="">All portals</option>{REGULAR_PORTALS.map((p) => <option key={p} value={p}>{PORTAL_NAMES[p]}</option>)}</select>
        </label>}
        {(hot || can.experience) && <Experience value={values.exp} />}
        {!hot && <label className={label}>Field<select name="category" defaultValue={values.category} className={field}><option value="">All fields</option>{Object.entries(FIELD_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {!hot && can.salary && <label className={label}>Salary at least<select name="salary" defaultValue={values.salary} className={field}><option value="">Any</option>{[...new Set(["3", "5", "7", "10", "15", values.salary])].filter(Boolean).map((v) => <option key={v} value={v}>{v} LPA</option>)}</select></label>}
      </div>
      {!hot && (missing || partial) && (
        <p className="mt-3 text-xs leading-5 text-slate-500">{missing ? `Most ${name} jobs do not state ${missing}, so ${missing.includes(" or ") ? "those filters are" : "that filter is"} not shown.` : `If a job does not state experience or salary, that filter is ignored for it. The job still appears, marked “not mentioned”.`}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><Search size={16} /> Search</button>
        <Link href={hot ? "/jobs?type=hot" : "/jobs"} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Clear all</Link>
        {!hot && can.salary && <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 sm:ml-auto">Show first<select name="sort" defaultValue={values.sort} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900"><option value="new">Newest</option><option value="salary">Highest salary</option></select></label>}
      </div>
    </form>
    </>
  );
}
