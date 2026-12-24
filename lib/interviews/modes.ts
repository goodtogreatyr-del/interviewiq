// The four ways to practise, in one place, so every screen uses the same names.
export type InterviewMode = "audio" | "frames" | "full" | "deep";
export type VideoMode = Exclude<InterviewMode, "audio">;

export const MODE_LABELS: Record<string, string> = {
  audio: "Voice interview",
  frames: "Video interview",
  video: "Video interview",
  full: "Video interview - Intense",
  deep: "Video Interview-Deep & Intense",
};

export const MODE_NOTES: Record<InterviewMode, string> = {
  audio: "Microphone only. Your spoken answers are scored.",
  frames: "Your camera is checked every 20 seconds for eye contact, posture, expression and setting.",
  full: "Your camera is checked every 5 seconds, so the report follows you closely from start to end.",
  deep: "The full recording is reviewed with sound: body language, pace, pauses and composure together.",
};

export const RECORDING_DAYS = 15;

export type RecordingInfo = {
  id: string;
  interview_id: string;
  duration_seconds: number;
  expires_at: string;
  deleted_at: string | null;
  deep_status: "none" | "running" | "done" | "failed";
  deep_error: string | null;
  deep_attempts: number;
};
export const RECORDING_FIELDS = "id, interview_id, duration_seconds, expires_at, deleted_at, deep_status, deep_error, deep_attempts";

export function daysLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
}
export function canWatch(r: Pick<RecordingInfo, "expires_at" | "deleted_at">): boolean {
  return !r.deleted_at && new Date(r.expires_at).getTime() > Date.now();
}
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
