import Link from "next/link";
import { Activity, ArrowUpRight, BarChart3, BookOpen, BriefcaseBusiness, CalendarDays, CheckCircle2, ChevronDown, Clock3, GraduationCap, LayoutDashboard, MessageSquareText, Settings, ShieldCheck, Users, Video } from "lucide-react";

const stats = [
  { label: "Total students", value: "1,248", change: "+8.2% this month", icon: Users },
  { label: "Interviews completed", value: "864", change: "69% completion rate", icon: CheckCircle2 },
  { label: "Average readiness", value: "76/100", change: "+4.6 points this month", icon: Activity },
  { label: "Pending interviews", value: "384", change: "Across all specializations", icon: Clock3 }
];

const students = [
  { initials: "AS", name: "Aarav Sharma", track: "Finance", type: "Domain", score: 88, status: "Completed" },
  { initials: "PM", name: "Priya Mehta", track: "Marketing", type: "HR + Domain", score: 84, status: "Completed" },
  { initials: "RK", name: "Rohan Kapoor", track: "Business Analytics", type: "HR", score: 72, status: "Completed" },
  { initials: "SI", name: "Sana Iqbal", track: "Human Resources", type: "Domain", score: 0, status: "Pending" }
];

function SidebarLink({ icon: Icon, label, active = false }: { icon: React.ElementType; label: string; active?: boolean }) {
  return (
    <a href="#" className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}>
      <Icon size={18} strokeWidth={1.8} />
      {label}
    </a>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen md:flex">
      <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22} /></div>
          <div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div>
        </div>
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
        <nav className="space-y-1">
          <SidebarLink icon={LayoutDashboard} label="Overview" active />
          <SidebarLink icon={Users} label="Students" />
          <SidebarLink icon={Video} label="Interview activity" />
          <SidebarLink icon={BarChart3} label="Analytics & reports" />
        </nav>
        <div className="mb-2 mt-8 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Management</div>
        <nav className="space-y-1">
          <SidebarLink icon={BookOpen} label="Interview tracks" />
          <SidebarLink icon={CalendarDays} label="Schedules" />
          <SidebarLink icon={ShieldCheck} label="Access & roles" />
          <SidebarLink icon={Settings} label="Settings" />
        </nav>
        <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><BriefcaseBusiness size={15} /> Placement team</div>
          <p className="text-sm font-semibold">Build a more prepared graduating class.</p>
          <p className="mt-2 text-xs leading-5 text-slate-300">Practice insights designed to support student development.</p>
        </div>
        <div className="mt-6 hidden items-center gap-3 border-t border-slate-100 px-2 pt-5 md:flex">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">AD</div>
          <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-800">Admin User</div><div className="text-xs text-slate-400">Placement administrator</div></div>
          <ChevronDown size={16} className="text-slate-400" />
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-sm font-medium text-slate-500">Tuesday, December 15, 2026</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Placement overview</h1><p className="mt-2 text-sm text-slate-500">Track interview progress and student placement readiness.</p></div>
          <div className="flex items-center gap-2"><button className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 shadow-sm">Current batch <ChevronDown className="ml-2 inline" size={15} /></button><button className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">Export report <ArrowUpRight className="ml-2 inline" size={15} /></button></div>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ label, value, change, icon: Icon }) => <div key={label} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18} /></span></div><div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</div><div className="mt-2 text-xs font-medium text-emerald-600">{change}</div></div>)}
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft">
            <div className="flex items-start justify-between"><div><h2 className="font-bold text-slate-900">Readiness by specialization</h2><p className="mt-1 text-sm text-slate-500">Average practice score · out of 100</p></div><button className="text-xs font-semibold text-indigo-600">View analytics</button></div>
            <div className="mt-7 space-y-5">
              {[["Finance",82],["Marketing",78],["Human Resources",74],["Operations",71],["Business Analytics",85],["Strategy & Consulting",76]].map(([name, score]) => <div key={name as string}><div className="mb-2 flex justify-between text-sm"><span className="font-medium text-slate-700">{name}</span><span className="font-semibold tabular-nums text-slate-900">{score}/100</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${score}%` }} /></div></div>)}
            </div>
            <p className="mt-5 text-[11px] text-slate-400">Illustrative sample data for interface preview. Not real student results.</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft">
            <div className="flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Interview mix</h2><p className="mt-1 text-sm text-slate-500">Completed practice sessions</p></div><MessageSquareText className="text-indigo-500" size={20} /></div>
            <div className="mt-8 flex items-center justify-center"><div className="relative grid h-44 w-44 place-items-center rounded-full" style={{ background: "conic-gradient(#4f46e5 0 58%, #a5b4fc 58% 100%)" }}><div className="grid h-32 w-32 place-items-center rounded-full bg-white text-center"><div><div className="text-3xl font-bold text-slate-900">864</div><div className="text-xs text-slate-400">Sessions</div></div></div></div></div>
            <div className="mt-7 flex justify-center gap-6 text-sm"><div className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-indigo-600" /> HR · 58%</div><div className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-indigo-300" /> Domain · 42%</div></div>
            <p className="mt-5 text-[11px] text-slate-400">Illustrative sample data for interface preview.</p>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5"><div><h2 className="font-bold text-slate-900">Recent student activity</h2><p className="mt-1 text-sm text-slate-500">A preview of student-level interview progress.</p></div><button className="text-sm font-semibold text-indigo-600">View all students <ArrowUpRight className="ml-1 inline" size={15} /></button></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-6 py-3 font-semibold">Student</th><th className="px-4 py-3 font-semibold">Specialization</th><th className="px-4 py-3 font-semibold">Interview</th><th className="px-4 py-3 font-semibold">Readiness</th><th className="px-6 py-3 font-semibold">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{students.map((student) => <tr key={student.name}><td className="px-6 py-4"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">{student.initials}</div><span className="font-semibold text-slate-800">{student.name}</span></div></td><td className="px-4 py-4 text-slate-500">{student.track}</td><td className="px-4 py-4 text-slate-500">{student.type}</td><td className="px-4 py-4">{student.score ? <span className="font-semibold text-slate-800">{student.score}/100</span> : <span className="text-slate-400">—</span>}</td><td className="px-6 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${student.status === "Completed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{student.status}</span></td></tr>)}</tbody></table></div>
          <div className="border-t border-slate-100 px-6 py-3 text-[11px] text-slate-400">All names, scores, and metrics shown here are fictional sample data.</div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Link href="/student" className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:border-indigo-200"><div className="flex items-center justify-between"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><GraduationCap size={20} /></div><ArrowUpRight className="text-slate-300 transition group-hover:text-indigo-600" size={18} /></div><h3 className="mt-4 font-bold text-slate-900">Student interview portal</h3><p className="mt-1 text-sm text-slate-500">Preview the student experience and interview tracks.</p></Link>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft"><div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={20} /></div><h3 className="mt-4 font-bold text-slate-900">Privacy-first by design</h3><p className="mt-1 text-sm text-slate-500">Role-based access and college-level data isolation are required before real student records are added.</p></div>
        </div>
        <footer className="mt-9 text-center text-xs text-slate-400">INTERVIEWIQ · MVP interface preview · Sample data only</footer>
      </section>
    </main>
  );
}
