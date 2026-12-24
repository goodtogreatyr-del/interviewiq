import Link from "next/link";
import { Briefcase, ClipboardCheck, FileText, Flame } from "lucide-react";

export type JobTab = "regular" | "hot" | "applications" | "resumes";

// The same four tabs on every student job page.
export default function JobTabs({ active, regular, hot, applied, student }: { active: JobTab; regular?: number; hot?: number; applied?: number; student: boolean }) {
  const tabs = [
    { id: "regular", label: "Regular jobs", href: "/jobs", icon: Briefcase, count: regular },
    { id: "hot", label: "Hot posts", href: "/jobs?type=hot", icon: Flame, count: hot },
    ...(student ? [{ id: "applications", label: "My applications", href: "/jobs/applications", icon: ClipboardCheck, count: applied }, { id: "resumes", label: "My resumes", href: "/jobs/resumes", icon: FileText, count: undefined }] : []),
  ];
  return (
    <nav aria-label="Job search" className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {tabs.map(({ id, label, href, icon: Icon, count }) => (
        <Link key={id} href={href} aria-current={active === id ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${active === id ? (id === "hot" ? "border-orange-600 bg-orange-600 text-white" : "border-indigo-600 bg-indigo-600 text-white") : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}><Icon size={16} />{label}{count !== undefined && <span className="opacity-75">{count}</span>}</Link>
      ))}
    </nav>
  );
}
