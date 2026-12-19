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

export async function webAsk(instructions: string, input: string): Promise<WebAnswer> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("The AI service is not configured.");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(55_000),
    body: JSON.stringify({
      model: "gpt-4.1",
      instructions,
      input,
      tools: [{ type: "web_search_preview", search_context_size: "high", user_location: { type: "approximate", country: "IN" } }],
      tool_choice: "required",
    }),
  });
  if (!response.ok) throw new Error(`Web search model error (${response.status}).`);
  const result = (await response.json()) as { output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string }> }> }> };
  let text = "";
  const cited = new Set<string>();
  for (const item of result.output ?? []) {
    for (const c of item.content ?? []) {
      if (c.type === "output_text") {
        text += c.text ?? "";
        for (const a of c.annotations ?? []) if (a.type === "url_citation" && a.url) cited.add(normUrl(a.url));
      }
    }
  }
  return { text, cited };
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
