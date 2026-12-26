"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import RoleInput from "./role-input";
import { LIVE_FLAG } from "./live-search";
import { clearPicked } from "@/lib/jobs/selection";
import { FIELD_NAMES, PORTAL_NAMES, REGULAR_PORTALS, supportOf, type Facets } from "@/lib/jobs/board";

type Values = { q: string; company: string; days: string; city: string; category: string; portal: string; exp: string; salary: string; sort: string };
const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const label = "block text-xs font-semibold text-slate-600";

function Experience({ value, onChange }: { value: string; onChange?: (v: string) => void }) {
  const known = ["", "0", "1", "2", "3", "4", "5"];
  return (
    <label className={label}>Your experience
      <select name="exp" defaultValue={value} onChange={onChange && ((e) => onChange(e.target.value))} className={field}><option value="">Any</option><option value="0">Fresher</option><option value="1">1 year</option>{["2", "3", "4", "5"].map((y) => <option key={y} value={y}>{y} years</option>)}{!known.includes(value) && <option value={value}>{value} years</option>}</select>
    </label>
  );
}
function Salary({ value }: { value: string }) {
  return <label className={label}>Salary at least<select name="salary" defaultValue={value} className={field}><option value="">Any</option>{[...new Set(["3", "5", "7", "10", "15", value])].filter(Boolean).map((v) => <option key={v} value={v}>{v} LPA</option>)}</select></label>;
}

// 1) a new search on the portals. Each portal is asked only for what it can filter on; the rest is applied to the list.
function PortalSearch({ values, facets, searched }: { values: Values; facets: Facets; searched: string[] }) {
  const [portal, setPortal] = useState(values.portal);
  const asksExp = portal !== "linkedin"; // LinkedIn job search has no experience filter any more
  const asksSalary = portal === "" || portal === "naukri"; // only Naukri can be asked for a salary band
  return (
    <form method="get" action="/jobs" onSubmit={() => { clearPicked(); try { sessionStorage.setItem(LIVE_FLAG, "1"); } catch { /* the page then offers a button instead */ } }} className="mt-4 rounded-2xl border border-indigo-200 bg-white p-4 shadow-soft md:p-5">
      <p className="mb-3 text-sm font-bold text-slate-800">Find jobs on the portals</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`${label} sm:col-span-2`}><span id="role-label">Which role are you looking for?</span><RoleInput value={values.q} searched={searched} className={field} /></div>
        <label className={label}>City<input name="city" defaultValue={values.city} list="job-cities" placeholder="Any city in India" autoComplete="off" className={field} /><datalist id="job-cities">{facets.cities.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className={label}>Company (optional)<input name="company" defaultValue={values.company} maxLength={40} placeholder="For example: HDFC" autoComplete="off" className={field} /></label>
        <label className={label}>Job portal
          <select name="portal" value={portal} onChange={(e) => setPortal(e.target.value)} className={field}><option value="">All portals</option>{REGULAR_PORTALS.map((p) => <option key={p} value={p}>{PORTAL_NAMES[p]}</option>)}</select>
        </label>
        {asksExp && <Experience value={values.exp} />}
        {asksSalary && <Salary value={values.salary} />}
        <label className={label}>Posted in<select name="days" defaultValue={values.days} className={field}><option value="1">Last 24 hours</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option></select></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><Search size={16} /> Search</button>
        <p className="flex-1 text-xs leading-5 text-slate-500">{portal === "linkedin" ? "LinkedIn is asked for the role, city, company and date. It has no experience or salary filter." : portal === "iimjobs" ? "iimjobs is asked for the role, city, company, experience and date. It has no salary filter." : portal === "naukri" ? "Naukri is asked for all of these." : "Naukri is asked for all of these, iimjobs for all but salary, LinkedIn for role, city, company and date. Saved jobs show at once; new ones are added when found."}</p>
      </div>
    </form>
  );
}
export default function JobFilters({ hot, hk, hq, facets, values, searched }: { hot: boolean; hk: string; hq: string; facets: Facets; values: Values; searched: string[] }) {
  const [portal, setPortal] = useState(values.portal);
  const can = supportOf(facets, portal);
  const name = PORTAL_NAMES[portal];
  const missing = portal ? [!can.experience && "experience", !can.salary && "salary"].filter(Boolean).join(" or ") : "";
  // "Clear filters" keeps the search itself: role, city, company and freshness
  const keep = new URLSearchParams(Object.entries({ q: values.q, city: values.city, company: values.company, days: values.days === "7" ? "" : values.days }).filter(([, v]) => v));
  const partial = !portal && REGULAR_PORTALS.some((p) => { const f = facets.portals[p]; return f && f.jobs > 0 && (f.experience < f.jobs || f.salary < f.jobs); });

  if (!hot) return (
    <>
      <PortalSearch values={values} facets={facets} searched={searched} />

      {/* 2) narrow down the jobs already found: no new search */}
      <form method="get" action="/jobs" onSubmit={() => clearPicked()} className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
        {values.q && <input type="hidden" name="q" value={values.q} />}
        {values.city && <input type="hidden" name="city" value={values.city} />}
        {values.company && <input type="hidden" name="company" value={values.company} />}
        {values.days !== "7" && <input type="hidden" name="days" value={values.days} />}
        <p className="mb-3 text-sm font-bold text-slate-800">Narrow down the jobs below</p>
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
          <button className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-900"><Search size={16} /> Apply filters</button>
          <Link href={`/jobs${keep.size ? `?${keep.toString()}` : ""}`} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Clear filters</Link>
        </div>
      </form>
    </>
  );

  return (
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
  );
}
