"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  AlertTriangle, BarChart3, Download, Brain, Briefcase, Calculator, Check, ChevronRight, ClipboardCopy, Compass, FileText, Flag,
  GraduationCap, Lightbulb, ListTree, Mail, MessageSquare, Newspaper, NotebookPen, Puzzle, Rocket, Scale, ShieldCheck,
  Sparkles, Target, Users, X, Zap,
} from "lucide-react";

export type WeakName = { name: string; batch: string; section: string; score: number };
export type PlanItem = {
  key: string;
  weakCount: number; // students below 60 in this skill
  scored: number; // students with a score in this skill
  students: WeakName[];
  download: string; // Excel list of these students
  skill: string;
  priority: "High" | "Medium";
  weakPct: number;
  ai: boolean;
  diagnosis: string;
  session: string;
  practice: string;
  faculty: string;
};
export type PlanGroup = { name: string; students: number; smallSample: boolean; summary: string; items: PlanItem[] };

type Icon = ComponentType<{ size?: number; className?: string }>;

const ICONS: Record<string, Icon> = {
  analytical_reasoning: Calculator,
  commercial_judgment: Scale,
  conceptual_knowledge: Brain,
  industry_awareness: Newspaper,
  ethical_business_judgment: ShieldCheck,
  communication_clarity: MessageSquare,
  problem_solving: Puzzle,
  business_application: Briefcase,
  answer_relevance: Target,
  structured_thinking: ListTree,
  examples_and_evidence: FileText,
  self_awareness_and_growth: Compass,
  interpersonal_and_teamwork: Users,
  leadership_and_problem_solving: Flag,
  career_motivation: Rocket,
};

const GROUP_COLORS = [
  "from-indigo-500 to-violet-500",
  "from-sky-500 to-cyan-500",
  "from-emerald-500 to-teal-500",
  "from-fuchsia-500 to-pink-500",
  "from-amber-500 to-orange-500",
  "from-rose-500 to-red-500",
];

function tone(weakPct: number) {
  return weakPct >= 50
    ? { ring: "#f43f5e", soft: "bg-rose-50", text: "text-rose-600", chip: "bg-rose-100 text-rose-700", grad: "from-rose-500 via-rose-500 to-orange-400", bar: "from-rose-500 to-orange-400", label: "Needs urgent work" }
    : { ring: "#f59e0b", soft: "bg-amber-50", text: "text-amber-600", chip: "bg-amber-100 text-amber-700", grad: "from-amber-500 to-yellow-400", bar: "from-amber-500 to-yellow-400", label: "Worth a session" };
}

function Ring({ pct, size = 84, stroke = 9, color, label = true }: { pct: number; size?: number; stroke?: number; color: string; label?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0.03, Math.min(1, pct / 100)) * c;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${filled} ${c}`} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-none">
        <div>
          <div className="font-extrabold text-slate-900" style={{ fontSize: Math.round(size * (pct >= 100 ? 0.2 : 0.24)) }}>{pct}%</div>
          {label && <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">weak</div>}
        </div>
      </div>
    </div>
  );
}

type Open = { group: PlanGroup; item: PlanItem } | null;

export default function PlanBoard({ college, groupKind, groups }: { college: string; groupKind: string; groups: PlanGroup[] }) {
  const [open, setOpen] = useState<Open>(null);

  // Cross-group ranking: where to act first.
  const ladder = useMemo(
    () =>
      groups
        .flatMap((g) => g.items.map((item) => ({ group: g, item })))
        .sort((a, b) => b.item.weakPct - a.item.weakPct || b.group.students - a.group.students)
        .slice(0, 6),
    [groups],
  );

  return (
    <>
      {/* Act-first ranking */}
      <div className="mt-5 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-900 to-indigo-900 px-5 py-4 text-white">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15"><Zap size={18} /></span>
          <div>
            <h3 className="text-base font-extrabold">Act first</h3>
            <p className="text-xs text-indigo-100/80">The biggest gaps across all {groupKind}s. Tap one to open its plan.</p>
          </div>
        </div>
        <ol className="divide-y divide-slate-100">
          {ladder.map(({ group, item }, i) => {
            const t = tone(item.weakPct);
            const Icon = ICONS[item.key] ?? BarChart3;
            return (
              <li key={`${group.name}-${item.key}`} className="flex items-center">
                <button type="button" onClick={() => setOpen({ group, item })} className="group flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:gap-4 sm:px-5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-extrabold text-slate-500">{i + 1}</span>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${t.soft} ${t.text}`}><Icon size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-bold text-slate-900">{item.skill}</span>
                      <span className="text-xs font-medium text-slate-400">{group.name}</span>
                    </span>
                    <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-100">
                      <span className={`block h-full rounded-full bg-gradient-to-r ${t.bar}`} style={{ width: `${Math.max(4, item.weakPct)}%` }} />
                    </span>
                  </span>
                  <span className="w-20 shrink-0 text-right"><span className={`block text-base font-extrabold ${t.text}`}>{item.weakPct}%</span><span className="block text-[11px] font-semibold text-slate-500">{item.weakCount} of {item.scored}</span></span>
                  <ChevronRight size={18} className="hidden shrink-0 text-slate-300 group-hover:text-indigo-500 sm:block" />
                </button>
                <DownloadLink item={item} group={group.name} compact />
              </li>
            );
          })}
        </ol>
      </div>

      {/* Group tiles */}
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        {groups.map((group, gi) => (
          <article key={group.name} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className={`flex items-center gap-3 bg-gradient-to-r ${GROUP_COLORS[gi % GROUP_COLORS.length]} px-5 py-4 text-white`}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/20 text-lg font-extrabold">{group.name.trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-extrabold">{group.name}</h3>
                <p className="text-xs text-white/85">{group.students} {group.students === 1 ? "student" : "students"}{group.smallSample ? " · small sample" : ""}</p>
              </div>
              <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold">{group.items.length} to fix</span>
            </div>
            {group.summary && <p className="px-5 pt-4 text-xs leading-5 text-slate-500">{group.summary}</p>}
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
              {group.items.map((item) => {
                const t = tone(item.weakPct);
                const Icon = ICONS[item.key] ?? BarChart3;
                return (
                  <div key={item.key} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOpen({ group, item })}
                    className="group relative flex flex-col items-center rounded-2xl border border-slate-100 bg-slate-50/60 p-4 text-center transition hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-white hover:shadow-md"
                  >
                    <span className={`absolute right-3 top-3 rounded-full px-2 py-0.5 text-[10px] font-bold ${t.chip}`}>{item.priority}</span>
                    <span className={`absolute left-3 top-3 grid h-8 w-8 place-items-center rounded-lg ${t.soft} ${t.text}`}><Icon size={16} /></span>
                    <div className="mt-5"><Ring pct={item.weakPct} color={t.ring} /></div>
                    <p className="mt-3 min-h-[2.5rem] text-sm font-bold leading-5 text-slate-900">{item.skill}</p>
                    <p className="mt-1 text-xs font-semibold text-slate-600">{item.weakCount} of {item.scored} students weak</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{item.ai ? "AI plan ready" : "General tip"}</p>
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white group-hover:bg-indigo-700">
                      {item.ai ? <Sparkles size={13} /> : <Lightbulb size={13} />} View action plan
                    </span>
                  </button>
                  <DownloadLink item={item} group={group.name} />
                  </div>
                );
              })}
            </div>
          </article>
        ))}
      </div>

      {open && <PlanModal college={college} groupKind={groupKind} group={open.group} item={open.item} onClose={() => setOpen(null)} />}
    </>
  );
}

function PlanModal({ college, groupKind, group, item, onClose }: { college: string; groupKind: string; group: PlanGroup; item: PlanItem; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const t = tone(item.weakPct);
  const Icon = ICONS[item.key] ?? BarChart3;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  // the list goes into the email; a very long one is cut there (email links have a size limit) and stays whole in Copy and the download
  const line = (s: WeakName, i: number) => `${i + 1}. ${s.name}${[s.batch, s.section && `Section ${s.section}`].filter(Boolean).length ? ` (${[s.batch, s.section && `Section ${s.section}`].filter(Boolean).join(", ")})` : ""}: ${s.score}`;
  const allLines = item.students.map(line);
  const nameLines = allLines.length > 40 ? [...allLines.slice(0, 40), `...and ${allLines.length - 40} more. The full list is in the Excel file from the Improvement hub.`] : allLines;
  const subject = `Improvement session: ${item.skill} for ${group.name} (${college})`;
  const text = [
    `Hello,`,
    ``,
    `After the latest mock interviews at ${college}, here is the suggested improvement session for the ${group.name} ${groupKind}.`,
    ``,
    `SKILL: ${item.skill} (${item.weakCount} of ${item.scored} students scored below 60, ${item.weakPct}%)`,
    ``,
    item.ai ? `WHAT WENT WRONG:\n${item.diagnosis}` : `FOCUS:\n${item.diagnosis}`,
    ...(item.ai ? [``, `SESSION PLAN:\n${item.session}`, ``, `STUDENT TASK (next 7 days):\n${item.practice}`, ``, `BEST LED BY:\n${item.faculty}`] : []),
    ``,
    `STUDENTS WHO NEED THIS SESSION (${item.weakCount}):`,
    ...nameLines,
    ``,
    `Regards,`,
    `Placement Cell, ${college}`,
  ].join("\n");

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const mailto = `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${text.replace(nameLines.join("\n"), allLines.join("\n"))}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked; the email button still works */ }
  }

  const steps: { title: string; body: string; icon: Icon; dot: string }[] = item.ai
    ? [
        { title: "What went wrong", body: item.diagnosis, icon: AlertTriangle, dot: "bg-rose-500" },
        { title: "Run this session", body: item.session, icon: Lightbulb, dot: "bg-indigo-500" },
        { title: "Student task · next 7 days", body: item.practice, icon: NotebookPen, dot: "bg-emerald-500" },
        { title: "Best led by", body: item.faculty, icon: GraduationCap, dot: "bg-amber-500" },
      ]
    : [{ title: "Focus area", body: item.diagnosis, icon: Lightbulb, dot: "bg-indigo-500" }];

  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Action plan: ${item.skill} for ${group.name}`} className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* hero */}
        <div className={`relative bg-gradient-to-br ${t.grad} px-5 pb-5 pt-4 text-white sm:px-6`}>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-white/20 text-white hover:bg-white/30"><X size={18} /></button>
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">{groupKind} · {group.name}</p>
          <div className="mt-3 flex items-center gap-4">
            <div className="rounded-full bg-white p-1.5 shadow-lg"><Ring pct={item.weakPct} size={92} color={t.ring} /></div>
            <div className="min-w-0 pr-8">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold"><Icon size={13} /> {t.label}</span>
              <h3 className="mt-2 text-xl font-extrabold leading-tight sm:text-2xl">{item.skill}</h3>
              <p className="mt-1 text-xs text-white/85">{item.weakPct}% of {group.students === 1 ? "the student" : `${group.students} students`} scored below 60</p>
            </div>
          </div>
          {item.ai && <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-indigo-700"><Sparkles size={12} /> Written from this group&apos;s real interviews</span>}
        </div>

        {/* step flow */}
        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          <ol className="relative space-y-5">
            {steps.map((s, i) => (
              <li key={s.title} className="relative flex gap-4">
                {i < steps.length - 1 && <span className="absolute left-[18px] top-10 h-[calc(100%-1rem)] w-0.5 bg-slate-200" aria-hidden="true" />}
                <span className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white shadow ${s.dot}`}><s.icon size={17} /></span>
                <div className="min-w-0 flex-1 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Step {i + 1}</p>
                  <h4 className="text-sm font-extrabold text-slate-900">{s.title}</h4>
                  <p className="mt-1.5 text-sm leading-6 text-slate-600">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-slate-900">Students weak in this skill: {item.weakCount} of {item.scored}</h4>
              <DownloadLink item={item} group={group.name} />
            </div>
            <ol className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm text-slate-700">{item.students.map((s, i) => <li key={i} className="flex justify-between gap-3"><span>{i + 1}. {s.name} <span className="text-xs text-slate-400">{[s.batch, s.section && `Section ${s.section}`].filter(Boolean).join(" · ")}</span></span><b className="text-rose-600">{s.score}</b></li>)}</ol>
            <p className="mt-2 text-[11px] text-slate-400">This list is included in the email to the faculty member.</p>
          </div>
          {!item.ai && <p className="mt-4 text-xs leading-5 text-slate-400">This is a general tip. Use “Generate AI action plan” on the page to get a plan written from this group&apos;s actual interviews.</p>}
        </div>

        {/* send */}
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-6">
          <label htmlFor="faculty-email" className="text-xs font-semibold text-slate-600">Send this plan to a faculty member</label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input id="faculty-email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="faculty@college.edu" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400" />
            <a
              href={emailOk ? mailto : undefined}
              aria-disabled={!emailOk}
              onClick={(e) => { if (!emailOk) e.preventDefault(); }}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${emailOk ? "bg-indigo-600 hover:bg-indigo-700" : "cursor-not-allowed bg-slate-300"}`}
            >
              <Mail size={16} /> Send by email
            </a>
            <button type="button" onClick={copy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              {copied ? <Check size={16} className="text-emerald-600" /> : <ClipboardCopy size={16} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Opens your email app with the plan already written, so you can review and press send.</p>
        </div>
      </div>
    </div>
  );
}

// The Excel list of the students who are weak in one skill of one group.
function DownloadLink({ item, group, compact = false }: { item: PlanItem; group: string; compact?: boolean }) {
  if (!item.weakCount) return null;
  return (
    <a href={item.download} aria-label={`Download the ${item.weakCount} students weak in ${item.skill}, ${group}`} title="Download these students (Excel)"
      className={compact ? "mr-3 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-700 sm:mr-4" : "inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"}>
      <Download size={compact ? 16 : 14} />{!compact && ` Download ${item.weakCount} ${item.weakCount === 1 ? "student" : "students"}`}
    </a>
  );
}
