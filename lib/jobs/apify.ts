// Small Apify REST client. The token lives only on the server (APIFY_TOKEN env variable).

const BASE = "https://api.apify.com/v2";

export function apifyConfigured(): boolean {
  return Boolean(process.env.APIFY_TOKEN);
}

function headers() {
  return { Authorization: `Bearer ${process.env.APIFY_TOKEN}`, "Content-Type": "application/json" };
}

// "username/actor-name" -> "username~actor-name". Also accepts the ID form.
export function actorPath(actorId: string): string {
  return actorId.trim().replace("/", "~");
}

export type ApifyRun = { id: string; status: string; defaultDatasetId: string };

export async function startRun(actorId: string, input: Record<string, unknown>, maxItems?: number | null, seconds = 900): Promise<ApifyRun> {
  const params = new URLSearchParams({ timeout: String(seconds) });
  if (maxItems && maxItems > 0) params.set("maxItems", String(maxItems));
  const response = await fetch(`${BASE}/acts/${encodeURIComponent(actorPath(actorId))}/runs?${params}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(input),
    cache: "no-store"
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(body?.error?.message ?? `Apify start failed (${response.status})`).slice(0, 300));
  }
  return { id: body.data.id, status: body.data.status, defaultDatasetId: body.data.defaultDatasetId };
}

export async function getRun(runId: string): Promise<ApifyRun> {
  const response = await fetch(`${BASE}/actor-runs/${encodeURIComponent(runId)}`, { headers: headers(), cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(body?.error?.message ?? `Apify status failed (${response.status})`).slice(0, 300));
  return { id: body.data.id, status: body.data.status, defaultDatasetId: body.data.defaultDatasetId };
}

export async function getItems(datasetId: string, limit: number): Promise<Record<string, unknown>[]> {
  const response = await fetch(
    `${BASE}/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json&limit=${limit}`,
    { headers: headers(), cache: "no-store" }
  );
  if (!response.ok) throw new Error(`Apify dataset read failed (${response.status})`);
  const body = await response.json();
  return Array.isArray(body) ? body : [];
}
