"use client";

import { useState } from "react";
import RoleInput from "../role-input";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The student's latest searches come first, already filled in. "Other role" opens a box with suggestions.
export default function RolePicker({ recent, value, onChange }: { recent: string[]; value: string; onChange: (role: string) => void }) {
  const [other, setOther] = useState(recent.length === 0 || (value.trim() !== "" && !recent.some((r) => same(r, value))));
  const pill = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-semibold ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`;
  return (
    <div className="mt-5">
      <p id="resume-role" className="text-sm font-semibold text-slate-700">Which role is it for?</p>
      {recent.length > 0 && (
        <>
          <p className="mt-0.5 text-xs text-slate-500">From your job search</p>
          <div role="group" aria-labelledby="resume-role" className="mt-2 flex flex-wrap gap-2">
            {recent.map((r) => { const on = !other && same(r, value); return <button key={r} type="button" aria-pressed={on} onClick={() => { setOther(false); onChange(r); }} className={pill(on)}>{r}</button>; })}
            <button type="button" aria-pressed={other} onClick={() => { if (!other) { setOther(true); onChange(""); } }} className={pill(other)}>Other role</button>
          </div>
        </>
      )}
      {other && <div className="mt-2 sm:max-w-md"><RoleInput value={value} searched={[]} labelledBy="resume-role" autoFocus={recent.length > 0} onValue={onChange} className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" /></div>}
    </div>
  );
}
