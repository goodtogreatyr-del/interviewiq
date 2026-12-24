import Link from "next/link";
import type { ReactNode } from "react";
import JobTabs, { type JobTab } from "./job-tabs";

// Frame for the student job pages other than the board itself.
export default function JobShell({ active, title, note, back, children, wide }: { active: JobTab; title: string; note: string; back?: { href: string; label: string }; children: ReactNode; wide?: boolean }) {
  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 pb-24 pt-8 md:px-10">
      <div className={`mx-auto ${wide ? "max-w-6xl" : "max-w-5xl"}`}>
        <Link href={back?.href ?? "/"} className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← {back?.label ?? "All apps"}</Link>
        {!back && <JobTabs active={active} student />}
        <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">{note}</p>
        <div className="mt-5">{children}</div>
      </div>
    </main>
  );
}
