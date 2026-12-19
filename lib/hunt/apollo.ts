const BASE = "https://api.apollo.io/api/v1";

export type ApolloResult<T = unknown> = { ok: boolean; status: number; data: T; error?: string };

export async function apollo<T = unknown>(key: string, method: "GET" | "POST", path: string, body?: unknown, query?: Record<string, string>): Promise<ApolloResult<T>> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-cache", "x-api-key": key },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const text = await res.text();
    let data: unknown = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 300) }; }
    if (!res.ok) {
      const d = data as { error?: string; message?: string; error_code?: string };
      return { ok: false, status: res.status, data: data as T, error: friendly(res.status, d.error || d.message || d.error_code) };
    }
    return { ok: true, status: res.status, data: data as T };
  } catch {
    return { ok: false, status: 0, data: {} as T, error: "Could not reach Apollo. Please try again." };
  }
}

function friendly(status: number, raw?: string) {
  if (status === 401) return "Apollo rejected the key. Please paste the key again.";
  if (status === 403) return `Apollo says this key or plan cannot do that${raw ? `: ${raw}` : ""}. Create the key with access to People Search and People Enrichment, or as a master key.`;
  if (status === 422) return `Apollo did not accept the filters${raw ? `: ${raw}` : ""}.`;
  if (status === 429) return "Apollo rate limit reached. Wait a minute and try again.";
  return raw ? `Apollo error: ${raw}` : `Apollo error (${status}).`;
}

// Company-size options Apollo accepts, as "min,max".
export const SIZE_OPTIONS = ["1,10", "11,20", "21,50", "51,100", "101,200", "201,500", "501,1000", "1001,2000", "2001,5000", "5001,10000", "10001,100000"];
export const SENIORITIES = ["owner", "founder", "c_suite", "partner", "vp", "head", "director", "manager", "senior", "entry"];

export const COST_EMAIL = 1;
export const COST_PHONE = 8;

export type ApolloPerson = {
  id: string;
  first_name?: string;
  last_name?: string;
  last_name_obfuscated?: string;
  name?: string;
  title?: string;
  email?: string;
  email_status?: string;
  linkedin_url?: string;
  city?: string;
  state?: string;
  country?: string;
  has_email?: boolean;
  has_direct_phone?: string | boolean;
  organization?: { name?: string; primary_domain?: string; website_url?: string; estimated_num_employees?: number };
  phone_numbers?: Array<{ sanitized_number?: string; raw_number?: string; number?: string }>;
};
