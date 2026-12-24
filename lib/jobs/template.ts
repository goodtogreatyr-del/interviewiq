// Fills {{placeholders}} in an Apify input template.
// A value that is exactly "{{x}}" keeps the real type (number, array). Empty values are dropped,
// so an optional filter (for example experience) simply disappears from the request.

export type TemplateContext = {
  keyword: string;
  city: string;
  cities: string[];
  other_cities: string[];
  exp_min: number | null;
  exp_max: number | null;
  max_jobs: number;
  days: number;
  linkedin_date: string;
  posted_limit: string;
};

export function buildContext(opts: {
  keyword: string;
  city: string;
  cities?: string[];
  expMin: number | null;
  expMax: number | null;
  maxJobs: number;
  days: number;
}): TemplateContext {
  const days = Math.max(1, opts.days);
  return {
    keyword: opts.keyword,
    city: opts.city,
    cities: opts.cities ?? (opts.city ? [opts.city] : []),
    other_cities: (opts.cities ?? []).filter((c) => c !== opts.city),
    exp_min: opts.expMin,
    exp_max: opts.expMax,
    max_jobs: opts.maxJobs,
    days,
    linkedin_date: days <= 1 ? "past24Hours" : days <= 7 ? "pastWeek" : "pastMonth",
    posted_limit: days <= 1 ? "24h" : days <= 7 ? "week" : "month"
  };
}

const WHOLE = /^\{\{\s*(\w+)\s*\}\}$/;
const PART = /\{\{\s*(\w+)\s*\}\}/g;

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function fill(value: unknown, ctx: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    const whole = value.match(WHOLE);
    if (whole) return ctx[whole[1]] ?? null;
    let missing = false;
    const text = value.replace(PART, (_m, name: string) => {
      const v = ctx[name];
      if (isEmpty(v)) {
        missing = true;
        return "";
      }
      return Array.isArray(v) ? v.join(", ") : String(v);
    });
    return missing && text.trim() === "" ? null : text.replace(/\s+/g, " ").replace(/^,\s*|,\s*$/g, "").trim();
  }
  if (Array.isArray(value)) {
    return value.map((item) => fill(item, ctx)).filter((item) => !isEmpty(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const filled = fill(item, ctx);
      if (!isEmpty(filled)) out[key] = filled;
    }
    return out;
  }
  return value;
}

export function fillTemplate(template: unknown, ctx: TemplateContext): Record<string, unknown> {
  const filled = fill(template, ctx as unknown as Record<string, unknown>);
  return filled && typeof filled === "object" && !Array.isArray(filled) ? (filled as Record<string, unknown>) : {};
}
