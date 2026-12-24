// Turns raw Apify rows into clean job rows. Code-first, no LLM: tolerant key lookup per field,
// optional per-source overrides (field_map), and strict rules about what is rejected.
// A row without title, company, city or link is dropped (never shown half-empty to students).

export type CleanJob = {
  portal: string;
  title: string;
  company: string;
  city: string;
  remote_type: "remote" | "hybrid" | "onsite" | null;
  exp_min: number | null;
  exp_max: number | null;
  salary_min: number | null;
  salary_max: number | null;
  skills: string[];
  category: string;
  matched_keyword: string | null;
  posted_date: string | null;
  job_link: string;
  description: string | null;
  dedupe_key: string;
  raw: Record<string, unknown>;
};

export type MapContext = { kind: string; keyword: string | null; city: string | null; fieldMap?: Record<string, unknown> | null; terms?: string[] | null; requireCity?: string | null };
export type MapResult = { job: CleanJob | null; reason?: string };

const KEYS = {
  title: ["title", "jobTitle", "job_title", "position", "role", "name", "designation"],
  company: ["companyName", "company", "company_name", "employer", "organization", "organisationName", "hiringOrganization", "companyDetail.name", "companyDetails.name", "author.name", "authorName"],
  location: ["location", "locations", "city", "jobLocation", "placeholders.location", "formattedLocation", "locationName", "address", "cities"],
  link: ["jobUrl", "jdURL", "jobLink", "applyUrl", "url", "link", "jobPostingUrl", "postUrl", "linkedinUrl", "canonicalUrl", "detailUrl"],
  description: ["description", "jobDescription", "descriptionText", "descriptionPlain", "shortDescription", "content", "text", "body"],
  experience: ["experience", "experienceText", "experienceRange", "workExperience", "exp", "requiredExperience"],
  expMin: ["minimumExperience", "experienceMinYears", "minExperience", "experienceMin", "min_experience", "experienceFrom"],
  expMax: ["maximumExperience", "experienceMaxYears", "maxExperience", "experienceMax", "max_experience", "experienceTo"],
  salary: ["salary", "salaryText", "salaryRange", "compensation", "salaryInfo", "salaryDetail", "salary_range", "ctc"],
  salaryMin: ["salaryMinLpa", "minSalary", "salaryMin", "minimumSalary", "salary.min", "salary.minValue"],
  salaryMax: ["salaryMaxLpa", "maxSalary", "salaryMax", "maximumSalary", "salary.max", "salary.maxValue"],
  posted: ["postedDate", "postedAt", "posted", "datePosted", "createdDate", "publishedAt", "postedOn", "date", "createdAt", "listedAt", "footerPlaceholderLabel", "postedTime", "postedAgo", "posted_at.date"],
  skills: ["tagsAndSkills", "skills", "keySkills", "tags", "requiredSkills", "skillsRequired", "keySkills.other", "keySkills.preferred", "mandatorySkills"],
  workMode: ["wfhLabel", "workplaceTypes", "workMode", "workplaceType", "remoteType", "jobType", "employmentType", "wfhType"]
} as const;

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (cur && typeof cur === "object") cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

function pick(row: Record<string, unknown>, field: keyof typeof KEYS, fieldMap?: Record<string, unknown> | null): unknown {
  const override = fieldMap?.[field];
  const list = typeof override === "string" ? [override, ...KEYS[field]] : Array.isArray(override) ? [...override.map(String), ...KEYS[field]] : [...KEYS[field]];
  for (const key of list) {
    const value = getPath(row, key);
    // an object without readable text (Naukri keySkills) is passed over, so the next name in the list is tried
    if (value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0) && !(typeof value === "object" && !Array.isArray(value) && !flatText(value))) return value;
  }
  return undefined;
}

function flatText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(flatText).filter(Boolean).join(", ");
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of ["label", "name", "text", "title", "city", "linkedinText", "value"]) {
      if (typeof o[k] === "string" && o[k]) return o[k] as string;
    }
  }
  return "";
}

const CITY_ALIASES: Record<string, string> = {
  bengaluru: "Bangalore", bangalore: "Bangalore", "bengaluru/bangalore": "Bangalore",
  gurgaon: "Gurugram", gurugram: "Gurugram",
  "new delhi": "Delhi", delhi: "Delhi", "delhi ncr": "Delhi NCR", "delhi / ncr": "Delhi NCR", ncr: "Delhi NCR", "national capital region": "Delhi NCR",
  noida: "Noida", "greater noida": "Noida", ghaziabad: "Ghaziabad", faridabad: "Faridabad",
  bombay: "Mumbai", mumbai: "Mumbai", "navi mumbai": "Navi Mumbai", thane: "Thane",
  pune: "Pune", chennai: "Chennai", madras: "Chennai", hyderabad: "Hyderabad", secunderabad: "Hyderabad",
  kolkata: "Kolkata", calcutta: "Kolkata", ahmedabad: "Ahmedabad", jaipur: "Jaipur", chandigarh: "Chandigarh",
  kochi: "Kochi", cochin: "Kochi", indore: "Indore", lucknow: "Lucknow", coimbatore: "Coimbatore", nagpur: "Nagpur"
};

export function normCity(raw: string): string {
  const first = raw.split(/[,/|;]| or /i)[0]?.trim() ?? "";
  const cleaned = first.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const alias = CITY_ALIASES[cleaned.toLowerCase()];
  if (alias) return alias;
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
}

export function parseExperience(text: string): { min: number | null; max: number | null } {
  const t = text.toLowerCase();
  const range = t.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = t.match(/(\d+(?:\.\d+)?)\s*\+/);
  if (plus) return { min: Number(plus[1]), max: null };
  const single = t.match(/(\d+(?:\.\d+)?)\s*(?:yr|year)/);
  if (single) return { min: Number(single[1]), max: Number(single[1]) };
  if (/fresher|entry|no experience/.test(t)) return { min: 0, max: 1 };
  return { min: null, max: null };
}

function lakh(n: number): number {
  if (n >= 100000) return n / 100000;
  if (n >= 1000 && n < 100000) return n * 12 / 100000; // monthly figure
  return n;
}

export function parseSalary(text: string): { min: number | null; max: number | null } {
  const t = text.toLowerCase().replace(/,/g, "");
  if (!t || /not disclosed|not specified|competitive|as per|negotiable|unpaid/.test(t)) return { min: null, max: null };
  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  if (nums.length === 0) return { min: null, max: null };
  const isCrore = /\bcr\b|crore/.test(t);
  const scale = (n: number) => (isCrore ? n * 100 : /lac|lakh|lpa/.test(t) ? n : lakh(n));
  const values = nums.slice(0, 2).map(scale).filter((n) => n > 0 && n < 1000);
  if (values.length === 0) return { min: null, max: null };
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min: Math.round(min * 100) / 100, max: Math.round(max * 100) / 100 };
}

export function parsePosted(value: unknown, now = new Date()): string | null {
  const iso = (d: Date) => (Number.isNaN(d.getTime()) || d.getTime() > now.getTime() + 86400000 ? null : d.toISOString().slice(0, 10));
  if (typeof value === "number") return iso(new Date(value < 1e12 ? value * 1000 : value));
  const text = flatText(value).trim();
  if (!text) return null;
  if (/^\d{10,13}$/.test(text)) return parsePosted(Number(text), now);
  const rel = text.toLowerCase().match(/(\d+)\s*(minute|min|hour|hr|day|week|month)s?\s*ago/);
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2];
    const days = unit.startsWith("min") || unit.startsWith("h") ? 0 : unit === "day" ? n : unit === "week" ? n * 7 : n * 30;
    return iso(new Date(now.getTime() - days * 86400000));
  }
  if (/just now|today|few (seconds|minutes|hours)|an? hour ago/.test(text.toLowerCase())) return iso(now);
  if (/yesterday/.test(text.toLowerCase())) return iso(new Date(now.getTime() - 86400000));
  const parsed = new Date(text.replace(/^posted:?\s*/i, ""));
  return iso(parsed);
}

const FIELD_RULES: Array<[string, RegExp]> = [
  ["hr", /(\bhr\b|human resource|talent acquisition|recruit|payroll|people (ops|partner)|learning and development|l&d)/],
  ["sales", /(\bsales\b|business development|\bbde?\b|account executive|relationship manager|key account)/],
  ["it", /(software|developer|engineer|devops|data (scientist|engineer|analyst)|python|\bjava\b|react|full.?stack|\bqa\b|tester|machine learning|\bai\b|cloud|cyber|it support|programmer)/],
  ["finance", /(financ|account|\baudit|\btax\b|taxation|banking|credit|investment|equity|treasury|\brisk\b|\bca\b|\bcfa\b|fp&a|\bloans?\b|insurance|actuar)/],
  ["marketing", /(marketing|\bbrand|\bseo\b|content|social media|digital|growth|campaign|communications|\bpr\b|copywrit)/],
  ["operations", /(operations|supply chain|logistics|procurement|warehouse|process|project manag|program manag|product manag|consult|strategy|analyst)/],
];

// The title says what the job is. Skills are read only when the title gives no answer, because one stray skill
// ("Software" on a courier sales job) used to file the job under the wrong field.
export function categorize(title: string, skills: string[]): string {
  for (const text of [title.toLowerCase(), skills.slice(0, 5).join(" ").toLowerCase()]) {
    const hit = FIELD_RULES.find(([, rule]) => rule.test(text));
    if (hit) return hit[0];
  }
  return "other";
}

// LinkedIn has no years-of-experience field, but most descriptions state it.
export function experienceFromText(text: string): { min: number | null; max: number | null } {
  const m = /(\d{1,2})\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?\+?\s*(?:years?|yrs?)[^.\n]{0,30}experience/i.exec(text);
  if (m && Number(m[1]) <= 20) return { min: Number(m[1]), max: m[2] ? Number(m[2]) : null };
  return /\bfreshers?\b[^.\n]{0,40}(welcome|can apply|apply|eligible)|open to freshers|no (prior )?experience (is )?(required|needed)/i.test(text) ? { min: 0, max: null } : { min: null, max: null };
}

// Indian portals list several cities on one job. All of them are kept, so a search for the second city finds it too.
export function allCities(raw: string): string {
  const names = raw.split(/[,/|;]/).map(normCity).filter(Boolean).filter((c, i, all) => all.indexOf(c) === i);
  let out = "";
  for (const n of names) { const next = out ? `${out}, ${n}` : n; if (next.length > 95) break; out = next; }
  return out;
}

function remoteType(row: Record<string, unknown>, text: string, fieldMap?: Record<string, unknown> | null): "remote" | "hybrid" | "onsite" | null {
  const mode = flatText(pick(row, "workMode", fieldMap)).toLowerCase();
  const blob = `${mode} ${text}`.toLowerCase();
  if (/hybrid/.test(blob)) return "hybrid";
  if (/remote|work from home|\bwfh\b/.test(blob)) return "remote";
  if (/on.?site|work from office|in.?office/.test(blob)) return "onsite";
  return null;
}

function cleanLink(url: string): string {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (/linkedin\.com/i.test(u.hostname)) {
      u.search = "";
      u.hash = "";
    }
    return u.toString();
  } catch {
    return "";
  }
}

function norm(value: string): string {
  return value.toLowerCase().replace(/\b(pvt|private|ltd|limited|llp|inc|india|technologies|solutions)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function stripHtml(html: string): string {
  return html.replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/(p|li|div|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}


// ---- LinkedIn post helpers: a post is only a job if it really announces an opening for the searched role ----

const HIRING_SIGNAL = /(hiring|vacanc|opening|apply|share your (cv|resume)|send your (cv|resume)|mail your (cv|resume)|email your (cv|resume)|drop your (cv|resume)|interested candidates|walk.?in|looking for (a|an|the)?\s*\w+)/i;
const SEEKER_SIGNAL = /(open to work|looking for (new )?opportunit|seeking (a )?(new )?(role|opportunit|job)|i am looking for a job|i'm looking for a job)/i;

function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 1);
}

export function postMentionsRole(text: string, keyword: string | null): boolean {
  if (!keyword) return true;
  const need = wordsOf(keyword);
  if (need.length === 0) return false;
  // The role must appear as a phrase (words next to each other, in order), so
  // "Sales Executive" matches "Sales Executives" but not "Executive Assistant to Sales Director".
  const hay = " " + wordsOf(text).join(" ") + " ";
  const phrase = need.join(" ");
  return hay.includes(" " + phrase + " ") || hay.includes(" " + phrase + "s ");
}

function cityFromText(text: string): string {
  const lower = text.toLowerCase();
  let best: { idx: number; city: string } | null = null;
  for (const [alias, city] of Object.entries(CITY_ALIASES)) {
    const m = new RegExp(`(^|[^a-z])${alias.replace(/[/ ]/g, "[/ ]")}([^a-z]|$)`).exec(lower);
    if (m && (best === null || m.index < best.idx)) best = { idx: m.index, city };
  }
  if (best) return best.city;
  return /\bremote\b|work from home|\bwfh\b/.test(lower) ? "Remote" : "";
}

// ---- India only ----
const FOREIGN = /\b(usa|u\.s\.a?|united states|united kingdom|u\.k\.|uk|uae|dubai|abu dhabi|sharjah|saudi|riyadh|jeddah|qatar|doha|kuwait|oman|bahrain|singapore|malaysia|kuala lumpur|canada|toronto|vancouver|australia|sydney|melbourne|new zealand|germany|berlin|munich|france|paris|netherlands|amsterdam|ireland|dublin|london|new york|san francisco|seattle|austin|boston|chicago|california|texas|europe|philippines|manila|indonesia|jakarta|thailand|bangkok|nigeria|lagos|kenya|nairobi|south africa|egypt|cairo|pakistan|karachi|lahore|bangladesh|dhaka|sri lanka|colombo|nepal|kathmandu)\b/i;
export const isForeignPlace = (text: string) => FOREIGN.test(text);

// A post is treated as outside India only when it names a foreign place and gives no sign of India at all.
export function looksForeign(text: string): boolean {
  if (!text || !FOREIGN.test(text)) return false;
  if (/\bindia\b|\bindian\b/i.test(text)) return false;
  const c = cityFromText(text);
  return !(c && c !== "Remote");
}

function mentionsCity(text: string, city: string): boolean {
  const lower = text.toLowerCase();
  const wanted = new Set([city]);
  if (city === "Delhi") wanted.add("Delhi NCR");
  const names = new Set<string>([city.toLowerCase()]);
  for (const [alias, value] of Object.entries(CITY_ALIASES)) if (wanted.has(value)) names.add(alias);
  return [...names].some((n) => new RegExp(`(^|[^a-z])${n.replace(/[/ ]/g, "[/ ]")}([^a-z]|$)`).test(lower));
}

function titleFromPost(text: string, keyword: string | null): string {
  const clean = text.replace(/#/g, "").replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
  if (keyword) {
    const escaped = keyword.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
    if (!/\s/.test(keyword.trim())) {
      // one-word role ("marketing", "analytics"): add the neighbouring words so the title reads like a role
      const words = clean.split(" ");
      const at = words.findIndex((w) => w.toLowerCase().replace(/[^a-z0-9+&]/g, "") === keyword.trim().toLowerCase());
      if (at >= 0) {
        const bad = new Set(["hiring", "for", "a", "an", "the", "we", "are", "is", "looking", "need", "needs", "urgent", "opening", "openings", "vacancy", "vacancies", "role", "position", "of", "in", "at", "to", "with", "and", "or", "immediate", "apply", "now", "our", "team", "new", "about", "join", "as", "hot", "on", "from", "into"]);
        const ok = (w: string | undefined) => !!w && /^[A-Za-z&/+-]{2,20}[,.:;]?$/.test(w) && !bad.has(w.toLowerCase().replace(/[^a-z]/g, ""));
        const before = ok(words[at - 1]) ? words[at - 1] : "";
        const after: string[] = [];
        for (let i = at + 1; i < words.length && after.length < 2 && ok(words[i]); i += 1) { after.push(words[i]); if (/[,.:;]$/.test(words[i])) break; }
        return [before, words[at], ...after].filter(Boolean).join(" ").replace(/[,.:;]+$/g, "").slice(0, 140);
      }
    }
    const m = new RegExp(`(${escaped})(\\s*\\([^)]{1,40}\\))?`, "i").exec(clean);
    if (m) return m[0].trim().slice(0, 140);
  }
  return (clean.split(/[.!?\n]/)[0] ?? clean).trim().slice(0, 120);
}

export function mapRow(row: Record<string, unknown>, ctx: MapContext): MapResult {
  const portal = ctx.kind === "linkedin_posts" ? "linkedin_post" : ctx.kind;
  const fieldMap = ctx.fieldMap ?? null;
  const description = stripHtml(flatText(pick(row, "description", fieldMap))).slice(0, 3000) || null;

  let title = flatText(pick(row, "title", fieldMap)).trim();
  let company = flatText(pick(row, "company", fieldMap)).trim();
  let postCity = "";
  if (ctx.kind === "linkedin_posts") {
    const post = description ?? "";
    if (SEEKER_SIGNAL.test(post)) return { job: null, reason: "job seeker post" };
    if (!HIRING_SIGNAL.test(post)) return { job: null, reason: "not a hiring post" };
    // a preset search has several role words; the post must mention at least one of them
    const roleWords = ctx.terms && ctx.terms.length > 0 ? ctx.terms : ctx.keyword ? [ctx.keyword] : [];
    const hit = roleWords.length === 0 ? null : roleWords.find((t) => postMentionsRole(post, t)) ?? null;
    if (roleWords.length > 0 && !hit) return { job: null, reason: "other role" };
    if (looksForeign(post)) return { job: null, reason: "outside India" };
    if (ctx.requireCity && !mentionsCity(post, ctx.requireCity)) return { job: null, reason: "other city" };
    title = titleFromPost(post, hit ?? ctx.keyword);
    postCity = ctx.requireCity || cityFromText(post);
    if (!company) company = flatText(getPath(row, "author.name")) || flatText(getPath(row, "author.info"));
  }
  if (!title) return { job: null, reason: "no title" };
  if (!company) return { job: null, reason: "no company" };

  const link = cleanLink(flatText(pick(row, "link", fieldMap)));
  if (!link) return { job: null, reason: "no link" };

  let locText = flatText(pick(row, "location", fieldMap));
  let city = normCity(locText);
  if (!city && /remote/i.test(locText)) city = "Remote";
  if (ctx.kind === "linkedin_posts") city = postCity || "India"; // never assume the searched city for a post
  else if (!city) city = normCity(ctx.city ?? "") || "India";

  const expMinRaw = pick(row, "expMin", fieldMap);
  const expMaxRaw = pick(row, "expMax", fieldMap);
  let exp = { min: null as number | null, max: null as number | null };
  if (expMinRaw !== undefined || expMaxRaw !== undefined) {
    const a = Number(flatText(expMinRaw));
    const b = Number(flatText(expMaxRaw));
    exp = { min: Number.isFinite(a) && expMinRaw !== undefined ? a : null, max: Number.isFinite(b) && expMaxRaw !== undefined ? b : null };
  } else {
    const expText = ctx.kind === "linkedin_posts"
      ? ((description ?? "").match(/\d+\s*(?:-|–|to)\s*\d+\s*(?:years|yrs|yr)|\d+\+?\s*(?:years|yrs)/i)?.[0] ?? "")
      : flatText(pick(row, "experience", fieldMap));
    exp = parseExperience(expText);
  }
  if (ctx.kind === "linkedin" && exp.min === null && exp.max === null) exp = experienceFromText(description ?? "");

  const smin = pick(row, "salaryMin", fieldMap);
  const smax = pick(row, "salaryMax", fieldMap);
  let salary = { min: null as number | null, max: null as number | null };
  if (smin !== undefined || smax !== undefined) {
    const a = Number(flatText(smin));
    const b = Number(flatText(smax));
    salary = {
      min: Number.isFinite(a) && smin !== undefined ? lakh(a) : null,
      max: Number.isFinite(b) && smax !== undefined ? lakh(b) : null
    };
  } else {
    salary = parseSalary(flatText(pick(row, "salary", fieldMap)));
  }

  const skillsRaw = pick(row, "skills", fieldMap);
  const skills = (Array.isArray(skillsRaw) ? skillsRaw.map(flatText) : flatText(skillsRaw).split(/[,|•]/))
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 40)
    .filter((s, i, all) => all.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i)
    .slice(0, 15);

  const posted = parsePosted(pick(row, "posted", fieldMap));
  const category = categorize(title, skills);

  return {
    job: {
      portal,
      title: title.slice(0, 300),
      company: company.slice(0, 200),
      city: ctx.kind === "naukri" || ctx.kind === "iimjobs" ? allCities(locText) || city : city,
      remote_type: remoteType(row, `${locText} ${title}`, fieldMap),
      exp_min: exp.min,
      exp_max: exp.max,
      salary_min: salary.min,
      salary_max: salary.max,
      skills,
      category,
      matched_keyword: ctx.keyword,
      posted_date: posted,
      job_link: link,
      description,
      dedupe_key: `${norm(company)}|${norm(title)}|${city.toLowerCase()}`.slice(0, 300),
      raw: {}
    }
  };
}
