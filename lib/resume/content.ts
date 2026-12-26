// A resume's content, and the one list of lines that the preview, the PDF and the Word file are all made from,
// so what the student sees is what gets downloaded.

export type Education = { degree: string; institute: string; year: string; score: string };
export type Work = { title: string; org: string; dates: string; points: string };
export type ResumeContent = {
  name: string; email: string; phone: string; city: string; linkedin: string;
  headline: string; // the target job title and 2 or 3 proven skills, under the name: the first thing an ATS and a recruiter read
  coursework: string; // PGDM subjects the student studied, comma separated
  summary: string; education: Education[]; experience: Work[]; projects: Work[];
  skills: string; certifications: string; achievements: string;
};

export const EMPTY_EDUCATION: Education = { degree: "", institute: "", year: "", score: "" };
export const EMPTY_WORK: Work = { title: "", org: "", dates: "", points: "" };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = <T>(v: unknown, max: number, one: (x: Record<string, unknown>) => T): T[] => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === "object").map((x) => one(x as Record<string, unknown>)) : []);
const work = (x: Record<string, unknown>): Work => ({ title: text(x.title, 120), org: text(x.org, 120), dates: text(x.dates, 40), points: text(x.points, 1500) });

export function toContent(raw: unknown): ResumeContent {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    name: text(v.name, 80), email: text(v.email, 120), phone: text(v.phone, 25), city: text(v.city, 60), linkedin: text(v.linkedin, 160),
    headline: text(v.headline, 120), coursework: text(v.coursework, 500),
    summary: text(v.summary, 700),
    education: list(v.education, 6, (x) => ({ degree: text(x.degree, 120), institute: text(x.institute, 160), year: text(x.year, 30), score: text(x.score, 40) })),
    experience: list(v.experience, 6, work), projects: list(v.projects, 6, work),
    skills: text(v.skills, 700), certifications: text(v.certifications, 1000), achievements: text(v.achievements, 1000),
  };
}

const rows = (v: string) => v.split("\n").map((s) => s.replace(/^[\s•*–-]+/, "").trim()).filter(Boolean);
export const skillList = (v: string) => v.split(/[,\n;]/).map((s) => s.trim()).filter(Boolean).filter((s, i, all) => all.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i);

export type Line = { kind: "name" | "headline" | "contact" | "heading" | "title" | "text" | "bullet"; text: string; right?: string };

// A fresher has no job yet, or only internships: education then comes before experience.
export const isFresher = (c: ResumeContent) => !c.experience.some((w) => (w.title.trim() || w.org.trim()) && !/\b(intern|internship|trainee|apprentice|summer|sip|live project)\b/i.test(`${w.title} ${w.org}`));

// Section names are the ordinary ones that resume-reading software looks for.
export function linesOf(c: ResumeContent): Line[] {
  const out: Line[] = [];
  out.push({ kind: "name", text: c.name.trim() || "Your name" });
  if (c.headline.trim()) out.push({ kind: "headline", text: c.headline.trim() });
  const contact = [c.phone, c.email, c.city, c.linkedin.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")].map((s) => s.trim()).filter(Boolean).join(" | ");
  if (contact) out.push({ kind: "contact", text: contact });
  const section = (heading: string, body: Line[]) => { if (body.length) out.push({ kind: "heading", text: heading }, ...body); };
  const works = (items: Work[]) => items.filter((w) => w.title.trim() || w.org.trim()).flatMap((w): Line[] => [
    { kind: "title", text: [w.title, w.org].map((s) => s.trim()).filter(Boolean).join(", "), right: w.dates.trim() || undefined },
    ...rows(w.points).map((t): Line => ({ kind: "bullet", text: t })),
  ]);
  section("SUMMARY", c.summary.trim() ? [{ kind: "text", text: c.summary.trim() }] : []);
  // skills right under the summary, so a recruiter sees them in the first seconds
  section("CORE SKILLS", skillList(c.skills).length ? [{ kind: "text", text: skillList(c.skills).join(", ") }] : []);
  const subjects = skillList(c.coursework);
  const education = () => section("EDUCATION", [...c.education.filter((e) => e.degree.trim() || e.institute.trim()).flatMap((e): Line[] => {
    const under = [e.institute.trim(), e.score.trim()].filter(Boolean).join(", ");
    return [{ kind: "title", text: e.degree.trim() || e.institute.trim(), right: e.year.trim() || undefined }, ...(e.degree.trim() && under ? [{ kind: "text", text: under } as Line] : [])];
  }), ...(subjects.length ? [{ kind: "text", text: `Relevant coursework: ${subjects.join(", ")}` } as Line] : [])]);
  if (isFresher(c)) education();
  section("EXPERIENCE", works(c.experience));
  if (!isFresher(c)) education();
  section("PROJECTS", works(c.projects));
  section("CERTIFICATIONS", rows(c.certifications).map((t) => ({ kind: "bullet", text: t })));
  section("ACHIEVEMENTS", rows(c.achievements).map((t) => ({ kind: "bullet", text: t })));
  return out;
}

export type Check = { ok: boolean; text: string; step: number };
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DATE = new RegExp(`^${MONTH} \\d{4}( ?[-–] ?(${MONTH} \\d{4}|present))?$`, "i");
// Short, honest checks. They say what is missing; they are not a score and promise nothing.
// pages: how long the PDF is, when the caller knows it.
export function checksOf(c: ResumeContent, targetRole: string, pages?: number): Check[] {
  const all = JSON.stringify(c).toLowerCase();
  const points = [...c.experience, ...c.projects].flatMap((w) => rows(w.points));
  const words = targetRole.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 && !["and", "the", "for"].includes(w));
  const has = (s: string) => words.length > 0 && words.every((w) => s.toLowerCase().includes(w.startsWith("exec") ? "exec" : w));
  const dates = [...c.experience, ...c.projects].map((w) => w.dates.trim()).filter(Boolean);
  const fresher = isFresher(c);
  return [
    { step: 0, ok: Boolean(c.name.trim() && /^\S+@\S+\.\S+$/.test(c.email.trim()) && c.phone.replace(/\D/g, "").length >= 10), text: "Name, email and a 10-digit phone number are filled in" },
    { step: 0, ok: has(c.headline), text: `Headline under your name shows the job title: ${targetRole}` },
    { step: 0, ok: c.summary.trim().length >= 60, text: "Summary has at least one full sentence" },
    { step: 0, ok: words.length > 0 && words.some((w) => c.summary.toLowerCase().includes(w)), text: `Summary mentions the role: ${targetRole}` },
    { step: 1, ok: c.education.some((e) => e.degree.trim() && e.institute.trim() && e.year.trim()), text: "Education has degree, institute and year" },
    ...(fresher ? [{ step: 1, ok: skillList(c.coursework).length >= 3, text: "At least 3 subjects you studied that matter for this role (Relevant coursework)" }] : []),
    { step: 2, ok: points.length >= 3, text: "At least 3 points of work, internship or project detail" },
    { step: 2, ok: points.some((p) => /\d/.test(p)), text: "At least one point has a number (size, %, time or money)" },
    { step: 2, ok: dates.every((d) => DATE.test(d)), text: "Dates are all written the same way, such as May 2026 - Jul 2026" },
    { step: 3, ok: skillList(c.skills).length >= 6, text: "At least 6 skills" },
    { step: 0, ok: !/[\u0900-\u0DFF]/.test(all), text: "Written in English letters, which resume software can read" },
    ...(pages === undefined ? [] : [{ step: 2, ok: fresher ? pages === 1 : pages <= 2, text: fresher ? (pages === 1 ? "Fits on one page" : `${pages} pages long. A fresher's resume should fit on one page: shorten the points.`) : (pages <= 2 ? `${pages} ${pages === 1 ? "page" : "pages"} long` : `${pages} pages long. Keep it to two pages.`) }]),
  ];
}

// "Walk-in || Sales Executive || Globiva || Gurugram" -> "Sales Executive"
export function cleanJobTitle(title: string): string {
  const parts = title.replace(/\(.*?\)|\[.*?\]/g, " ").split(/\s*(?:\|\||\||\s-\s|:)\s*/).map((s) => s.trim()).filter(Boolean);
  const good = parts.find((p) => !/^(walk.?in|urgent|hiring|immediate|wfh|work from home|opening|job|vacancy|we are hiring)\b/i.test(p) && /[a-z]{3}/i.test(p)) ?? parts[0] ?? title;
  return titleRole(good.replace(/\b(urgent(ly)?|hiring|required|walk.?in)\b/gi, " "));
}
// The name of a resume made for one job, so it is found again for that job.
export const jobResumeName = (job: { title: string; company: string }) => `${cleanJobTitle(job.title)} - ${job.company.trim()}`.replace(/\s+/g, " ").slice(0, 60).trim();

export function fileName(c: ResumeContent, targetRole: string): string {
  const clean = (s: string) => s.normalize("NFKD").replace(/[^A-Za-z0-9 ]/g, " ").trim().replace(/\s+/g, "_");
  return [clean(c.name) || "Resume", clean(targetRole), "Resume"].filter(Boolean).join("_").slice(0, 110);
}

// ---- matching a resume to a job ----
const FILLER = new Set(["executive", "manager", "associate", "assistant", "senior", "junior", "trainee", "officer", "specialist", "intern", "lead", "head", "and", "the", "for", "with"]);
const wordsIn = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 1);
export type ResumeRef = { id: string; target_role: string; skills: string; field: string; content: ResumeContent; origin?: "job_search" | "campus" };

// "Sales Execs", "sales executive" and "Executive - Sales" are one role
const roleKey = (s: string) => [...new Set(wordsIn(s).filter((w) => !["and", "the", "for", "with", "of", "in", "job", "jobs"].includes(w)).map((w) => (w.startsWith("exec") ? "executive" : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)))].sort().join(" ");
export const sameRole = (a: string, b: string) => roleKey(a) !== "" && roleKey(a) === roleKey(b);
export const titleRole = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 60).replace(/(^|[\s/-])(\p{Ll})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

export function bestResume(job: { title: string; category: string }, resumes: ResumeRef[]): ResumeRef | null {
  const title = new Set(wordsIn(job.title));
  let best: { r: ResumeRef; score: number } | null = null;
  for (const r of resumes) {
    const words = wordsIn(r.target_role);
    const strong = words.filter((w) => !FILLER.has(w) && title.has(w)).length;
    const score = strong * 3 + (r.field !== "other" && r.field === job.category ? 2 : 0) + (strong ? words.filter((w) => FILLER.has(w) && title.has(w)).length : 0);
    if (score > 0 && (!best || score > best.score)) best = { r, score };
  }
  return best?.r ?? null;
}

// Skills the job lists that the resume does not mention.
export function missingSkills(jobSkills: string[], resumeText: string): string[] {
  const hay = ` ${wordsIn(resumeText).join(" ")} `;
  return jobSkills.filter((s) => { const w = wordsIn(s).filter((x) => x !== "ms" && x !== "microsoft"); return w.length > 0 && !hay.includes(` ${w.join(" ")} `); }).slice(0, 8);
}

