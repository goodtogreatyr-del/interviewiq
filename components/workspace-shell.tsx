import Link from "next/link";
import type { ReactNode } from "react";
import { Activity, BarChart3, BookOpen, FileText, GraduationCap, HeartPulse, TrendingUp, Users, Video } from "lucide-react";

const NAV = [
  ["Dashboard", "/workspace/overview", BarChart3],
  ["Student reports", "/workspace/reports", FileText],
  ["Skill analysis", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Interview tracks", "/workspace/tracks", BookOpen],
  ["System health", "/workspace/health", HeartPulse],
] as const;

// The placement team's menu, in one place for every page.
export function WorkspaceSidebar({ active, collegeName, email, role }: { active: string; collegeName: string; email?: string | null; role?: string }) {
  return (
    <aside className="w-full shrink-0 border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-60 md:border-b-0 md:border-r md:px-4">
      <Link href="/workspace/overview" className="mb-5 flex items-center gap-3 px-2 md:mb-8">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22} /></span>
        <span><span className="block text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></span><span className="block text-xs text-slate-500">{collegeName}</span></span>
      </Link>
      <nav aria-label="Placement workspace" className="flex gap-1 overflow-x-auto md:block md:space-y-1">
        {NAV.map(([label, href, Icon]) => (
          <Link key={href} href={href} aria-current={active === href ? "page" : undefined} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active === href ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18} />{label}</Link>
        ))}
      </nav>
      {email && <div className="mt-8 hidden border-t border-slate-100 px-2 pt-5 md:block"><p className="truncate text-sm font-semibold text-slate-800">{email}</p><p className="mt-1 text-xs capitalize text-slate-500">{role?.replaceAll("_", " ")}</p></div>}
    </aside>
  );
}

export function WorkspacePage({ active, collegeName, email, role, title, note, children }: { active: string; collegeName: string; email?: string | null; role?: string; title: string; note: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f6f7fb] md:flex">
      <WorkspaceSidebar active={active} collegeName={collegeName} email={email} role={role} />
      <section className="min-w-0 flex-1 px-4 py-7 md:px-8">
        <header className="mb-6 pr-0 md:pr-52"><h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">{note}</p></header>
        {children}
      </section>
    </main>
  );
}

export function WorkspaceMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">{title}</h1><p className="mt-2 text-sm leading-6 text-slate-600">{message}</p><Link href="/login" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Go to sign in</Link></section>
    </main>
  );
}
