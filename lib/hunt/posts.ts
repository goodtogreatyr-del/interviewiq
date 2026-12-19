// Turns raw LinkedIn post rows from the Apify actor into clean hiring-post records.

const HIRING = /\b(hiring|we are hiring|we're hiring|vacanc(?:y|ies)|openings?|job opening|recruit(?:ing|ment)|walk-?in|apply now|looking for|join (?:our|us)|campus)\b/i;
const SEEKER = /(open to work|looking for (?:a |new )?(?:job|opportunit|role)|seeking (?:a |new )?(?:job|opportunit|role)|#opentowork|i am looking for|i'm looking for)/i;
const FRESHER = /\b(freshers?|campus|graduates?|trainees?|interns?|internships?|entry[- ]level|batch of 20\d\d|20\d\d (?:batch|pass-?outs?)|0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)|bulk hiring|mass hiring|walk-?in drive|pass-?outs?)\b/i;

function getPath(row: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), row);
}
function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  return "";
}
function first(row: Record<string, unknown>, paths: string[]): string {
  for (const p of paths) {
    const s = str(getPath(row, p));
    if (s) return s;
  }
  return "";
}

export type CleanPost = {
  post_url: string;
  author_name: string | null;
  author_headline: string | null;
  author_url: string | null;
  body: string;
  tags: string[];
  posted_at: string | null;
};

export function mapPost(row: Record<string, unknown>): { post: CleanPost | null; reason?: string } {
  const body = first(row, ["content", "text", "description", "body", "commentary"]).replace(/\s+\n/g, "\n").slice(0, 3500);
  const url = first(row, ["linkedinUrl", "postUrl", "url", "link"]).split("?")[0];
  if (!body || !/^https:\/\/(www\.)?linkedin\.com\//i.test(url)) return { post: null, reason: "no text or link" };
  if (SEEKER.test(body)) return { post: null, reason: "job seeker" };
  if (!HIRING.test(body)) return { post: null, reason: "not hiring" };
  if (!FRESHER.test(body)) return { post: null, reason: "not for freshers" };

  const tags: string[] = [];
  if (/campus|pass-?outs?|batch of 20\d\d|20\d\d (?:batch)/i.test(body)) tags.push("Campus");
  if (/bulk hiring|mass hiring|walk-?in/i.test(body)) tags.push("Bulk hiring");
  if (/\bfreshers?\b|entry[- ]level|0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)/i.test(body)) tags.push("Freshers");
  if (/trainee/i.test(body)) tags.push("Trainee");
  if (/\binterns?\b|internship/i.test(body)) tags.push("Internship");

  let postedRaw = getPath(row, "postedAt.date") ?? getPath(row, "postedAt") ?? getPath(row, "posted_at") ?? getPath(row, "createdAt");
  if (postedRaw && typeof postedRaw === "object") postedRaw = (postedRaw as Record<string, unknown>).date ?? (postedRaw as Record<string, unknown>).timestamp;
  let posted: string | null = null;
  if (typeof postedRaw === "number") posted = new Date(postedRaw > 1e12 ? postedRaw : postedRaw * 1000).toISOString();
  else if (typeof postedRaw === "string" && !Number.isNaN(Date.parse(postedRaw))) posted = new Date(postedRaw).toISOString();

  return {
    post: {
      post_url: url,
      author_name: first(row, ["author.name", "authorName", "author.fullName"]) || null,
      author_headline: first(row, ["author.info", "author.headline", "authorHeadline", "author.occupation"]) || null,
      author_url: first(row, ["author.linkedinUrl", "author.url", "authorUrl", "author.profileUrl"]) || null,
      body,
      tags: tags.length ? tags : ["Hiring"],
      posted_at: posted,
    },
  };
}

// Replaces {{query}} / {{max_posts}} in the owner's input template.
export function fillInput(template: unknown, vars: { query: string; max_posts: number }): unknown {
  if (typeof template === "string") {
    if (template === "{{max_posts}}") return vars.max_posts;
    return template.replaceAll("{{query}}", vars.query).replaceAll("{{max_posts}}", String(vars.max_posts));
  }
  if (Array.isArray(template)) return template.map((t) => fillInput(t, vars));
  if (template && typeof template === "object") {
    return Object.fromEntries(Object.entries(template as Record<string, unknown>).map(([k, v]) => [k, fillInput(v, vars)]));
  }
  return template;
}
