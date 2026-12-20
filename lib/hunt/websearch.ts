// OpenAI web search through the Responses API (uses the existing OPENAI_API_KEY; no extra key needed).

export type WebAnswer = { text: string; cited: Set<string> };

export function normUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = "";
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"].forEach((k) => x.searchParams.delete(k));
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`.toLowerCase();
  } catch {
    return u.toLowerCase();
  }
}

type OutputItem = {
  type?: string;
  action?: { url?: string; sources?: Array<{ url?: string }> };
  content?: Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string }> }>;
};

async function callModel(apiKey: string, payload: Record<string, unknown>) {
  return fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(55_000),
    body: JSON.stringify(payload),
  });
}

export async function webAsk(instructions: string, input: string): Promise<WebAnswer> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("The AI service is not configured.");
  const base = { model: "gpt-4.1", instructions, input, tool_choice: "required" };
  const location = { type: "approximate", country: "IN" };
  // Preferred: GA web_search tool that also reports every page it read. Falls back to the preview tool.
  let response = await callModel(apiKey, { ...base, tools: [{ type: "web_search", user_location: location }], include: ["web_search_call.action.sources"] });
  if (!response.ok && response.status === 400) {
    response = await callModel(apiKey, { ...base, tools: [{ type: "web_search_preview", search_context_size: "high", user_location: location }] });
  }
  if (!response.ok) throw new Error(`Web search model error (${response.status}).`);
  const result = (await response.json()) as { output?: OutputItem[] };
  let text = "";
  const cited = new Set<string>();
  for (const item of result.output ?? []) {
    if (item.type === "web_search_call") {
      for (const src of item.action?.sources ?? []) if (src.url) cited.add(normUrl(src.url));
      if (item.action?.url) cited.add(normUrl(item.action.url));
    }
    for (const c of item.content ?? []) {
      if (c.type === "output_text") {
        text += c.text ?? "";
        for (const a of c.annotations ?? []) if (a.type === "url_citation" && a.url) cited.add(normUrl(a.url));
      }
    }
  }
  return { text, cited };
}

// Second check for links the search did not report: open the page and make sure it loads and mentions the company.
export async function pageMentions(url: string, needle: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(7000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; InterviewIQ/1.0)", Accept: "text/html" },
    });
    if (!res.ok) return false;
    const html = (await res.text()).slice(0, 400_000).toLowerCase();
    return html.includes(needle.toLowerCase());
  } catch {
    return false;
  }
}

export function parseJsonBlock<T>(text: string): T | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

export function domainOf(url: string): string | null {
  try {
    const h = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
    return h.includes(".") ? h : null;
  } catch {
    return null;
  }
}
