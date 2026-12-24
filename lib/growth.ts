// Shared growth/improvement analytics. Pure functions: no database access here.
// Skill scores come from the eight rubric dimensions stored with every assessment report.

export type Track = "HR" | "DOMAIN";

export const WEAK_BELOW = 60;
export const STRONG_FROM = 70;

export const HR_SKILLS: Record<string, string> = {
  answer_relevance: "Answer relevance",
  communication_clarity: "Communication clarity",
  structured_thinking: "Structured thinking",
  examples_and_evidence: "Examples and evidence",
  self_awareness_and_growth: "Self-awareness and growth",
  interpersonal_and_teamwork: "Teamwork",
  leadership_and_problem_solving: "Leadership and problem-solving",
  career_motivation: "Career motivation",
};

export const DOMAIN_SKILLS: Record<string, string> = {
  conceptual_knowledge: "Conceptual knowledge",
  business_application: "Business application",
  analytical_reasoning: "Analytical reasoning",
  problem_solving: "Problem solving",
  industry_awareness: "Industry awareness",
  commercial_judgment: "Commercial judgment",
  communication_clarity: "Communication clarity",
  ethical_business_judgment: "Ethical business judgment",
};

export function skillLabels(track: Track) {
  return track === "HR" ? HR_SKILLS : DOMAIN_SKILLS;
}

// Practical, faculty-ready actions per skill (what to do when many students are weak here).
export const SKILL_ACTIONS: Record<string, string> = {
  answer_relevance: "Run a mock-interview drill: students answer the question asked in 60 seconds, then peers say whether it was answered.",
  communication_clarity: "Hold a short communication workshop on speaking in simple, ordered sentences; follow with recorded self-introductions.",
  structured_thinking: "Teach one answer structure (for example STAR or Point-Reason-Example) and practise it on five common questions.",
  examples_and_evidence: "Ask every student to prepare three real stories (project, internship, club) with numbers, and rehearse them aloud.",
  self_awareness_and_growth: "Run a reflection session: strengths, one real failure, and what each student changed afterwards.",
  interpersonal_and_teamwork: "Use group exercises or case rounds, then debrief on listening, conflict and credit-sharing.",
  leadership_and_problem_solving: "Give a small live problem to solve in teams, then have students narrate how they led and decided.",
  career_motivation: "Hold a one-to-one career-goal session: why this role, why this company, and a 3-year plan.",
  conceptual_knowledge: "Schedule a revision workshop on the core concepts of this domain, followed by a short quiz and viva.",
  business_application: "Run 2 to 3 live case studies where students apply concepts to a real company situation.",
  analytical_reasoning: "Practise numbers-first reasoning: give datasets or P&L extracts and ask for the insight out loud.",
  problem_solving: "Use case-solving rounds with a clear structure: define the problem, options, recommendation.",
  industry_awareness: "Start a weekly industry news habit: each student presents one development and its business impact.",
  commercial_judgment: "Hold workshops on pricing, margins, trade-offs and risk, using real company decisions.",
  ethical_business_judgment: "Discuss 2 to 3 ethical dilemma cases and have students defend a decision with reasons.",
};

export type SkillStatus = "fixed" | "improving" | "repeated" | "strength" | "needs_work" | "steady" | "new_ok";

export type ReportInput = {
  id: string;
  created_at: string;
  track: Track;
  overall_score: number | null;
  rubric_scores: Record<string, unknown> | null;
  presence_scores?: Record<string, unknown> | null;
  recommendations?: unknown;
};

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

export type SkillGrowth = {
  id: string;
  label: string;
  tag: string;
  series: number[];
  first: number;
  latest: number;
  best: number;
  weakCount: number;
  count: number;
  status: SkillStatus;
};

export type Growth = {
  interviews: { id: string; date: string; track: Track; overall: number | null }[];
  counts: { total: number; hr: number; domain: number };
  firstOverall: number | null;
  latestOverall: number | null;
  // HR and Domain interviews are scored on different rubrics, so a change is only meaningful within one track
  byTrack: Record<Track, { count: number; first: number | null; latest: number | null }>;
  skills: SkillGrowth[];
  strengths: SkillGrowth[];
  workOn: SkillGrowth[];
  fixedCount: number;
  openCount: number;
  recommendations: string[];
};

export function classifySkill(series: number[]): { status: SkillStatus; weakCount: number } {
  const n = series.length;
  const latest = series[n - 1];
  const first = series[0];
  const weakCount = series.filter((v) => v < WEAK_BELOW).length;
  if (n === 1) {
    if (latest >= STRONG_FROM) return { status: "strength", weakCount };
    if (latest < WEAK_BELOW) return { status: "needs_work", weakCount };
    return { status: "new_ok", weakCount };
  }
  const earlierWeak = series.slice(0, -1).some((v) => v < WEAK_BELOW);
  if (earlierWeak && latest >= STRONG_FROM) return { status: "fixed", weakCount };
  if (latest < WEAK_BELOW && weakCount >= 2) return { status: "repeated", weakCount };
  if (latest - first >= 8 && latest < STRONG_FROM) return { status: "improving", weakCount };
  if (latest >= STRONG_FROM) return { status: "strength", weakCount };
  if (latest < WEAK_BELOW) return { status: "needs_work", weakCount };
  return { status: "steady", weakCount };
}

// Presence scores live beside the spoken-answer rubric, so they flow into the same growth view,
// the same improvement hub and the same reports instead of sitting in a corner of their own.
import { PRESENCE_LABELS } from "./interviews/presence";

export function buildGrowth(reports: ReportInput[]): Growth {
  const sorted = [...reports].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const map = new Map<string, { label: string; tag: string; series: number[] }>();

  for (const report of sorted) {
    const labels = skillLabels(report.track);
    for (const key of Object.keys(labels)) {
      const value = num(report.rubric_scores?.[key]);
      if (value === null) continue;
      const shared = key === "communication_clarity";
      const id = shared ? key : `${report.track}:${key}`;
      const entry = map.get(id) ?? {
        label: labels[key],
        tag: shared ? "HR + Domain" : report.track === "HR" ? "HR" : "Domain",
        series: [],
      };
      entry.series.push(Math.round(value));
      map.set(id, entry);
    }

    for (const [key, label] of Object.entries(PRESENCE_LABELS)) {
      const value = num(report.presence_scores?.[key]);
      if (value === null) continue;
      const id = `presence:${key}`;
      const entry = map.get(id) ?? { label, tag: "On camera", series: [] };
      entry.series.push(Math.round(value));
      map.set(id, entry);
    }
  }

  const skills: SkillGrowth[] = [...map.entries()].map(([id, entry]) => {
    const { status, weakCount } = classifySkill(entry.series);
    return {
      id,
      label: entry.label,
      tag: entry.tag,
      series: entry.series,
      first: entry.series[0],
      latest: entry.series[entry.series.length - 1],
      best: Math.max(...entry.series),
      weakCount,
      count: entry.series.length,
      status,
    };
  });

  const interviews = sorted.map((r) => ({
    id: r.id,
    date: r.created_at,
    track: r.track,
    overall: num(r.overall_score) === null ? null : Math.round(num(r.overall_score) as number),
  }));
  const overalls = interviews.filter((i) => i.overall !== null).map((i) => i.overall as number);

  const perTrack = (track: Track) => {
    const vals = interviews.filter((i) => i.track === track && i.overall !== null).map((i) => i.overall as number);
    return { count: interviews.filter((i) => i.track === track).length, first: vals.length ? vals[0] : null, latest: vals.length ? vals[vals.length - 1] : null };
  };

  const strengths = skills.filter((s) => s.latest >= STRONG_FROM).sort((a, b) => b.latest - a.latest).slice(0, 3);
  const workOn = skills
    .filter((s) => s.status === "repeated" || s.status === "needs_work" || s.latest < STRONG_FROM)
    .sort((a, b) => {
      const rank = (s: SkillGrowth) => (s.status === "repeated" ? 0 : s.status === "needs_work" ? 1 : 2);
      return rank(a) - rank(b) || a.latest - b.latest;
    })
    .slice(0, 3);

  const latestReport = sorted[sorted.length - 1];
  const recs = Array.isArray(latestReport?.recommendations)
    ? (latestReport.recommendations as unknown[]).filter((r): r is string => typeof r === "string").slice(0, 3)
    : [];

  return {
    interviews,
    counts: {
      total: sorted.length,
      hr: sorted.filter((r) => r.track === "HR").length,
      domain: sorted.filter((r) => r.track === "DOMAIN").length,
    },
    firstOverall: overalls.length ? overalls[0] : null,
    latestOverall: overalls.length ? overalls[overalls.length - 1] : null,
    byTrack: { HR: perTrack("HR"), DOMAIN: perTrack("DOMAIN") },
    skills,
    strengths,
    workOn,
    fixedCount: skills.filter((s) => s.status === "fixed").length,
    openCount: skills.filter((s) => s.status === "repeated" || s.status === "needs_work").length,
    recommendations: recs,
  };
}

// ---------- College-level aggregation (admin / placement staff) ----------

export type CollegeReport = {
  studentName?: string;
  targetRole?: string;
  targetCompany?: string;
  created_at: string;
  track: Track;
  studentId: string;
  batch: string;
  section: string;
  domain: string;
  industry: string;
  rubric_scores: Record<string, unknown> | null;
  presence_scores?: Record<string, unknown> | null;
  presence_overall?: number | null;
  overall_score: number | null;
  // Real, AI-written text from the student's assessment (used to build group action plans).
  improvementAreas?: string[];
  recommendations?: string[];
  targetRoleText?: string;
};

export type GroupBy = "domain" | "industry" | "batch" | "section" | "all";

export type SkillStat = { key: string; label: string; avg: number; weakPct: number; n: number };
export type GroupStat = {
  name: string;
  students: number;
  avgOverall: number | null;
  skills: SkillStat[];
  actions: { key: string; label: string; weakPct: number; priority: "High" | "Medium"; action: string }[];
  smallSample: boolean;
};

export function aggregateByGroup(reports: CollegeReport[], track: Track, by: GroupBy): GroupStat[] {
  const labels = skillLabels(track);
  const keyOf = (r: CollegeReport) =>
    by === "domain" ? r.domain : by === "industry" ? r.industry : by === "batch" ? r.batch : by === "section" ? `Section ${r.section || "Not set"}` : "All students";

  // Latest report per (student, group) so heavy users do not dominate the picture.
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    if (r.track !== track) continue;
    const k = `${r.studentId}|${keyOf(r)}`;
    const prev = latest.get(k);
    if (!prev || prev.created_at < r.created_at) latest.set(k, r);
  }

  const groups = new Map<string, CollegeReport[]>();
  for (const r of latest.values()) {
    const g = keyOf(r);
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }

  const out: GroupStat[] = [];
  for (const [name, rows] of groups) {
    const statFor = (key: string, label: string, pick: (r: CollegeReport) => number | null): SkillStat => {
      const vals = rows.map(pick).filter((v): v is number => v !== null);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const weak = vals.filter((v) => v < WEAK_BELOW).length;
      return { key, label, avg: Math.round(avg), weakPct: vals.length ? Math.round((weak / vals.length) * 100) : 0, n: vals.length };
    };
    const skills: SkillStat[] = [
      ...Object.keys(labels).map((key) => statFor(key, labels[key], (r) => num(r.rubric_scores?.[key]))),
      // presence counts as a skill of the group, so weak eye contact shows up in the faculty plan too
      ...Object.entries(PRESENCE_LABELS).map(([key, label]) => statFor(`presence:${key}`, `${label} (on camera)`, (r) => num(r.presence_scores?.[key]))),
    ].filter((s) => s.n > 0 || !s.key.startsWith("presence:"));
    const overalls = rows.map((r) => num(r.overall_score)).filter((v): v is number => v !== null);
    const students = new Set(rows.map((r) => r.studentId)).size;
    const actions = [...skills]
      .filter((s) => s.n > 0 && s.weakPct >= 30)
      .sort((a, b) => b.weakPct - a.weakPct || a.avg - b.avg)
      .slice(0, 2)
      .map((s) => ({
        key: s.key,
        label: s.label,
        weakPct: s.weakPct,
        priority: (s.weakPct >= 50 ? "High" : "Medium") as "High" | "Medium",
        action: SKILL_ACTIONS[s.key] ?? "Plan a focused faculty-led practice session on this skill.",
      }));
    out.push({
      name,
      students,
      avgOverall: overalls.length ? Math.round(overalls.reduce((a, b) => a + b, 0) / overalls.length) : null,
      skills,
      actions,
      smallSample: rows.length < 3,
    });
  }
  return out.sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
}

export function contextLabel(context: Record<string, unknown> | null, kind: "specialization" | "industry"): string {
  const base = typeof context?.[kind] === "string" ? (context[kind] as string).trim() : "";
  const other = typeof context?.[`${kind}_other`] === "string" ? (context[`${kind}_other`] as string).trim() : "";
  if (base === "Other") return other || "Other";
  return base || "Not specified";
}

// ---------- Leaderboards and focus list (Excel) ----------

export type ScoreBand = "good" | "warn" | "bad";

export function scoreBand(score: number | null | undefined): ScoreBand | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  return score >= STRONG_FROM ? "good" : score >= WEAK_BELOW ? "warn" : "bad";
}

export function bandLabel(score: number | null | undefined): string {
  const band = scoreBand(score);
  return band === "good" ? "Strong" : band === "warn" ? "Watch" : band === "bad" ? "Needs support" : "";
}

export type LeaderRow = {
  group: string;
  rank: number;
  student: string;
  studentId: string;
  batch: string;
  domain: string;
  industry: string;
  score: number;
  hrScore: number | null;
  interviews: number;
  date: string;
  weakest: string;
};

function weakestSkill(scores: Record<string, unknown> | null, track: Track): string {
  const labels = skillLabels(track);
  let worstKey = "";
  let worst = 101;
  for (const key of Object.keys(labels)) {
    const value = num(scores?.[key]);
    if (value !== null && value < worst) { worst = value; worstKey = key; }
  }
  return worstKey ? `${labels[worstKey]} (${Math.round(worst)})` : "";
}

export function buildLeaderboard(reports: CollegeReport[], by: "domain" | "industry"): LeaderRow[] {
  const hrLatest = new Map<string, CollegeReport>();
  for (const r of reports) {
    if (r.track !== "HR") continue;
    const prev = hrLatest.get(r.studentId);
    if (!prev || prev.created_at < r.created_at) hrLatest.set(r.studentId, r);
  }

  const latest = new Map<string, CollegeReport>();
  const counts = new Map<string, number>();
  for (const r of reports) {
    if (r.track !== "DOMAIN") continue;
    const key = `${r.studentId}|${by === "domain" ? r.domain : r.industry}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const prev = latest.get(key);
    if (!prev || prev.created_at < r.created_at) latest.set(key, r);
  }

  const rows: Omit<LeaderRow, "rank">[] = [];
  for (const [key, r] of latest) {
    const score = num(r.overall_score);
    if (score === null) continue;
    const hr = hrLatest.get(r.studentId);
    const hrScore = hr ? num(hr.overall_score) : null;
    rows.push({
      group: by === "domain" ? r.domain : r.industry,
      student: r.studentName || "Student",
      studentId: r.studentId,
      batch: r.batch,
      domain: r.domain,
      industry: r.industry,
      score: Math.round(score),
      hrScore: hrScore === null ? null : Math.round(hrScore),
      interviews: counts.get(key) ?? 1,
      date: r.created_at.slice(0, 10),
      weakest: weakestSkill(r.rubric_scores, "DOMAIN"),
    });
  }

  const byGroup = new Map<string, Omit<LeaderRow, "rank">[]>();
  for (const row of rows) byGroup.set(row.group, [...(byGroup.get(row.group) ?? []), row]);

  const out: LeaderRow[] = [];
  for (const group of [...byGroup.keys()].sort((a, b) => a.localeCompare(b))) {
    const members = byGroup.get(group)!.sort((a, b) => b.score - a.score || a.student.localeCompare(b.student));
    for (const member of members) {
      out.push({ ...member, rank: 1 + members.filter((m) => m.score > member.score).length });
    }
  }
  return out;
}

export type FocusRow = {
  student: string;
  batch: string;
  track: "HR" | "Domain";
  domain: string;
  industry: string;
  score: number;
  weakest: string;
  date: string;
};

// Students whose latest assessment in a track is below the weak threshold, lowest first.
export function buildFocusList(reports: CollegeReport[]): FocusRow[] {
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    const key = `${r.studentId}|${r.track}`;
    const prev = latest.get(key);
    if (!prev || prev.created_at < r.created_at) latest.set(key, r);
  }
  const rows: FocusRow[] = [];
  for (const r of latest.values()) {
    const score = num(r.overall_score);
    if (score === null || score >= WEAK_BELOW) continue;
    rows.push({
      student: r.studentName || "Student",
      batch: r.batch,
      track: r.track === "HR" ? "HR" : "Domain",
      domain: r.track === "DOMAIN" ? r.domain : "—",
      industry: r.track === "DOMAIN" ? r.industry : "—",
      score: Math.round(score),
      weakest: weakestSkill(r.rubric_scores, r.track),
      date: r.created_at.slice(0, 10),
    });
  }
  return rows.sort((a, b) => a.score - b.score || a.student.localeCompare(b.student));
}


// ---------- Two-sheet placement workbook: student details + summary ----------

export type OverallStatus = "Strong" | "Watch" | "Needs support" | "";

// Tracks use different rubrics, so scores are never averaged together:
// any latest score below 60 = Needs support, all latest scores at 70+ = Strong, otherwise Watch.
export function overallStatus(scores: Array<number | null | undefined>): OverallStatus {
  const present = scores.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!present.length) return "";
  if (present.some((v) => v < WEAK_BELOW)) return "Needs support";
  if (present.every((v) => v >= STRONG_FROM)) return "Strong";
  return "Watch";
}

export function weakShareBand(pct: number): ScoreBand {
  return pct >= 50 ? "bad" : pct >= 30 ? "warn" : "good";
}

export type StudentRow = {
  batch: string;
  section: string;
  student: string;
  studentId: string;
  domain: string;
  industry: string;
  domainScore: number | null;
  hrScore: number | null;
  presenceScore: number | null;
  status: OverallStatus;
  domainRank: number | null;
  domainRankOf: number;
  industryRank: number | null;
  industryRankOf: number;
  interviews: number;
  weakestDomain: string;
  weakestHr: string;
  targetRole: string;
  targetCompany: string;
  date: string;
};

// One row per student per (domain, industry) they practised, using the latest Domain report;
// students with only an HR report get one row with the Domain columns empty.
export function buildStudentRows(reports: CollegeReport[]): StudentRow[] {
  const hrLatest = new Map<string, CollegeReport>();
  const entry = new Map<string, CollegeReport>();
  const entryCount = new Map<string, number>();
  const domainLatest = new Map<string, CollegeReport>();
  const industryLatest = new Map<string, CollegeReport>();
  const newer = (a: CollegeReport | undefined, b: CollegeReport) => !a || a.created_at < b.created_at;

  for (const r of reports) {
    if (r.track === "HR") {
      if (newer(hrLatest.get(r.studentId), r)) hrLatest.set(r.studentId, r);
      continue;
    }
    const ek = `${r.studentId}|${r.domain}|${r.industry}`;
    entryCount.set(ek, (entryCount.get(ek) ?? 0) + 1);
    if (newer(entry.get(ek), r)) entry.set(ek, r);
    const dk = `${r.studentId}|${r.domain}`;
    if (newer(domainLatest.get(dk), r)) domainLatest.set(dk, r);
    const ik = `${r.studentId}|${r.industry}`;
    if (newer(industryLatest.get(ik), r)) industryLatest.set(ik, r);
  }

  const groupScores = (map: Map<string, CollegeReport>, groupOf: (r: CollegeReport) => string) => {
    const out = new Map<string, Map<string, number>>();
    for (const r of map.values()) {
      const score = num(r.overall_score);
      if (score === null) continue;
      const g = groupOf(r);
      const inner = out.get(g) ?? new Map<string, number>();
      inner.set(r.studentId, Math.round(score));
      out.set(g, inner);
    }
    return out;
  };
  const domainScores = groupScores(domainLatest, (r) => r.domain);
  const industryScores = groupScores(industryLatest, (r) => r.industry);
  const rankIn = (scores: Map<string, Map<string, number>>, group: string, studentId: string): { rank: number | null; of: number } => {
    const inner = scores.get(group);
    const own = inner?.get(studentId);
    if (!inner || own === undefined) return { rank: null, of: inner?.size ?? 0 };
    return { rank: 1 + [...inner.values()].filter((v) => v > own).length, of: inner.size };
  };

  const rows: StudentRow[] = [];
  const studentsWithDomain = new Set<string>();
  for (const r of entry.values()) {
    studentsWithDomain.add(r.studentId);
    const score = num(r.overall_score);
    const hr = hrLatest.get(r.studentId);
    const hrScore = hr ? num(hr.overall_score) : null;
    const d = rankIn(domainScores, r.domain, r.studentId);
    const i = rankIn(industryScores, r.industry, r.studentId);
    const domainScore = score === null ? null : Math.round(score);
    const hrRounded = hrScore === null ? null : Math.round(hrScore);
    rows.push({
      batch: r.batch,
      section: r.section || "Not set",
      student: r.studentName || "Student",
      studentId: r.studentId,
      domain: r.domain,
      industry: r.industry,
      domainScore,
      hrScore: hrRounded,
      presenceScore: num(r.presence_overall) ?? (hr ? num(hr.presence_overall) : null),
      status: overallStatus([domainScore, hrRounded]),
      domainRank: d.rank,
      domainRankOf: d.of,
      industryRank: i.rank,
      industryRankOf: i.of,
      interviews: entryCount.get(`${r.studentId}|${r.domain}|${r.industry}`) ?? 1,
      weakestDomain: weakestSkill(r.rubric_scores, "DOMAIN"),
      weakestHr: hr ? weakestSkill(hr.rubric_scores, "HR") : "",
      targetRole: r.targetRole ?? "",
      targetCompany: r.targetCompany ?? "",
      date: r.created_at.slice(0, 10),
    });
  }
  for (const hr of hrLatest.values()) {
    if (studentsWithDomain.has(hr.studentId)) continue;
    const hrScore = num(hr.overall_score);
    const hrRounded = hrScore === null ? null : Math.round(hrScore);
    rows.push({
      batch: hr.batch, section: hr.section || "Not set", student: hr.studentName || "Student", studentId: hr.studentId,
      domain: "—", industry: "—", domainScore: null, hrScore: hrRounded, presenceScore: num(hr.presence_overall), status: overallStatus([hrRounded]),
      domainRank: null, domainRankOf: 0, industryRank: null, industryRankOf: 0, interviews: 0,
      weakestDomain: "", weakestHr: weakestSkill(hr.rubric_scores, "HR"),
      targetRole: hr.targetRole ?? "", targetCompany: hr.targetCompany ?? "", date: hr.created_at.slice(0, 10),
    });
  }
  return rows.sort((a, b) =>
    a.batch.localeCompare(b.batch) || a.domain.localeCompare(b.domain) || a.industry.localeCompare(b.industry)
    || (b.domainScore ?? -1) - (a.domainScore ?? -1) || a.student.localeCompare(b.student));
}

export type GroupSummaryRow = {
  name: string;
  students: number;
  avg: number | null;
  weakPct: number;
  strong: number;
  watch: number;
  needs: number;
  weakest: string;
  action: string;
  smallSample: boolean;
};

// Aggregated (no student names) view of one track, grouped by batch, domain, industry or whole college.
export function buildGroupSummary(reports: CollegeReport[], track: Track, by: GroupBy): GroupSummaryRow[] {
  const keyOf = (r: CollegeReport) => (by === "domain" ? r.domain : by === "industry" ? r.industry : by === "batch" ? r.batch : by === "section" ? `Section ${r.section || "Not set"}` : "All students");
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    if (r.track !== track) continue;
    const k = `${r.studentId}|${keyOf(r)}`;
    const prev = latest.get(k);
    if (!prev || prev.created_at < r.created_at) latest.set(k, r);
  }
  const bands = new Map<string, { strong: number; watch: number; needs: number; total: number }>();
  for (const r of latest.values()) {
    const score = num(r.overall_score);
    if (score === null) continue;
    const g = keyOf(r);
    const b = bands.get(g) ?? { strong: 0, watch: 0, needs: 0, total: 0 };
    if (score >= STRONG_FROM) b.strong += 1; else if (score >= WEAK_BELOW) b.watch += 1; else b.needs += 1;
    b.total += 1;
    bands.set(g, b);
  }
  return aggregateByGroup(reports, track, by).map((g) => {
    const b = bands.get(g.name) ?? { strong: 0, watch: 0, needs: 0, total: 0 };
    const scored = g.skills.filter((s) => s.n > 0);
    const worst = scored.length ? [...scored].sort((x, y) => x.avg - y.avg)[0] : null;
    return {
      name: g.name,
      students: g.students,
      avg: g.avgOverall,
      weakPct: b.total ? Math.round((b.needs / b.total) * 100) : 0,
      strong: b.strong,
      watch: b.watch,
      needs: b.needs,
      weakest: worst ? `${worst.label} (${worst.avg})` : "",
      action: g.actions[0]?.action ?? "No skill is a major gap right now. Keep practising.",
      smallSample: g.smallSample,
    };
  });
}

// Student-level status counts (latest HR + latest Domain score per student), no names.
export function statusCounts(reports: CollegeReport[]): { students: number; strong: number; watch: number; needs: number } {
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    const k = `${r.studentId}|${r.track}`;
    const prev = latest.get(k);
    if (!prev || prev.created_at < r.created_at) latest.set(k, r);
  }
  const perStudent = new Map<string, number[]>();
  for (const r of latest.values()) {
    const score = num(r.overall_score);
    if (score === null) continue;
    perStudent.set(r.studentId, [...(perStudent.get(r.studentId) ?? []), Math.round(score)]);
  }
  let strong = 0, watch = 0, needs = 0;
  for (const scores of perStudent.values()) {
    const status = overallStatus(scores);
    if (status === "Strong") strong += 1; else if (status === "Needs support") needs += 1; else watch += 1;
  }
  return { students: perStudent.size, strong, watch, needs };
}
