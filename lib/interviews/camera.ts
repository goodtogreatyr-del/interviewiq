// Camera support for video interviews. No video file is ever recorded or uploaded: the browser takes still
// frames while the interview runs, sends them once for the presence review, and drops them.
//
// Two depths, chosen by the college:
//   frames - a light check, one picture every 20 seconds, up to 10.
//   full   - a picture every 5 seconds, evenly thinned to 40 before sending, so the review can follow how
//            the candidate held up over the whole interview without shipping megabytes.

export type CaptureMode = "frames" | "full";

const PROFILE: Record<CaptureMode, { every: number; keep: number; send: number; width: number; quality: number }> = {
  frames: { every: 20000, keep: 10, send: 10, width: 512, quality: 0.6 },
  full: { every: 5000, keep: 160, send: 40, width: 384, quality: 0.5 },
};

export type FrameCapture = { stop: () => void; frames: () => string[]; mode: CaptureMode };

// Keep the first, the last and an even spread in between, so the whole interview is represented.
function thin(items: string[], target: number): string[] {
  if (items.length <= target) return items;
  const step = (items.length - 1) / (target - 1);
  return Array.from({ length: target }, (_, i) => items[Math.round(i * step)]);
}

export function startFrameCapture(video: HTMLVideoElement, mode: CaptureMode = "frames"): FrameCapture {
  const profile = PROFILE[mode];
  const shots: string[] = [];
  const canvas = document.createElement("canvas");

  const grab = () => {
    if (shots.length >= profile.keep) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;
    canvas.width = profile.width;
    canvas.height = Math.round((h / w) * profile.width);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    shots.push(canvas.toDataURL("image/jpeg", profile.quality));
  };

  const first = window.setTimeout(grab, 6000);
  const timer = window.setInterval(grab, profile.every);
  return {
    mode,
    stop: () => { window.clearTimeout(first); window.clearInterval(timer); grab(); },
    frames: () => thin(shots, profile.send),
  };
}

export const VIDEO_MODE_LABELS: Record<string, string> = {
  audio_only: "Voice only",
  frames: "Voice and camera (light check)",
  full: "Voice and camera (full interview)",
  student_choice: "Let each student choose",
};

// Browsers report a blocked camera or microphone with terse names like "NotAllowedError" or
// "Permission denied", which tells a student nothing. These messages say what to press.
export function mediaErrorMessage(error: unknown, wantedCamera: boolean): string {
  const name = (error as { name?: string } | null)?.name ?? "";
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const what = wantedCamera ? "camera and microphone" : "microphone";

  if (name === "NotAllowedError" || /permission denied|not allowed/i.test(raw)) {
    return `Your browser is blocking the ${what}. Click the camera or lock icon at the left of the address bar, set Camera and Microphone to Allow, then reload this page and start again.`;
  }
  if (name === "NotFoundError" || /not found|no device/i.test(raw)) {
    return wantedCamera
      ? "No camera was found on this device. Choose Voice only, or connect a webcam and try again."
      : "No microphone was found. Connect one and try again.";
  }
  if (name === "NotReadableError" || /in use|could not start/i.test(raw)) {
    return `Another app is already using your ${what}. Close Zoom, Meet or any other call and try again.`;
  }
  if (name === "SecurityError") {
    return "This page must be opened directly over https for the camera to work. Open the site in a normal browser tab and try again.";
  }
  return raw || `The ${what} could not be started.`;
}
