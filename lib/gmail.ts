import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Apply by email from the student's own Gmail. Google's "gmail.send" permission lets the app send mail as the student;
// it cannot read their mail. The long-lived token is encrypted here with GMAIL_TOKEN_KEY before it is stored.
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://interviewiq.worldofopportunities.in").replace(/\/+$/, "");
export const GMAIL_REDIRECT = `${SITE}/api/gmail/callback`;
const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];

export const gmailConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && (process.env.GMAIL_TOKEN_KEY ?? "").length >= 32);

const key = () => createHash("sha256").update(process.env.GMAIL_TOKEN_KEY ?? "").digest();
export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function open(sealed: string): string {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

export function authUrl(state: string): string {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", redirect_uri: GMAIL_REDIRECT, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, cache: "no-store", signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(data.error_description ?? data.error ?? `Google answered ${res.status}`));
  return data as { access_token: string; refresh_token?: string; id_token?: string; scope?: string };
}

export async function exchange(code: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: GMAIL_REDIRECT });
  const payload = t.id_token ? JSON.parse(Buffer.from(t.id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string } : {};
  return { refresh: t.refresh_token ?? "", email: String(payload.email ?? ""), canSend: (t.scope ?? "").includes("gmail.send") };
}
export const accessToken = async (refresh: string) => (await token({ refresh_token: refresh, grant_type: "refresh_token" })).access_token;
export async function revoke(refresh: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST", cache: "no-store" }).catch(() => {});
}

const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);
const wrap = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");
// one plain-text email with the resume (or several CVs) attached, in the form Gmail's API expects
export function mime(to: string, subject: string, body: string, file: { name: string; data: Buffer } | Array<{ name: string; data: Buffer; type?: string }>): string {
  const cut = `iq${randomBytes(12).toString("hex")}`;
  const files = Array.isArray(file) ? file : [file];
  const lines = [
    `To: ${to}`, `Subject: ${word(subject.replace(/[\r\n]+/g, " "))}`, "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${cut}"`, "",
    `--${cut}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(Buffer.from(body, "utf8").toString("base64")),
    ...files.flatMap((f) => {
      const name = f.name.replace(/["\r\n]/g, "");
      return [`--${cut}`, `Content-Type: ${"type" in f && f.type ? f.type : "application/pdf"}; name="${word(name)}"`, `Content-Disposition: attachment; filename="${word(name)}"`, "Content-Transfer-Encoding: base64", "", wrap(f.data.toString("base64"))];
    }),
    `--${cut}--`, "",
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}
export async function send(access: string, raw: string): Promise<string> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(30_000), body: JSON.stringify({ raw }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(data.error?.message ?? `Gmail answered ${res.status}`));
  return String(data.id ?? "");
}
