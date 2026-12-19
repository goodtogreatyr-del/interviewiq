import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Apollo keys are stored encrypted. HUNT_ENC_SECRET is preferred; the OpenAI key is a fallback so the feature works before it is set.
function secretKey(): Buffer {
  const secret = process.env.HUNT_ENC_SECRET || process.env.OPENAI_API_KEY;
  if (!secret) throw new Error("Server secret is not configured.");
  return createHash("sha256").update(`interviewiq-hunt:${secret}`).digest();
}

export function encryptKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decryptKey(stored: string): string {
  const [iv, tag, enc] = stored.split(".");
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64")), decipher.final()]).toString("utf8");
}
