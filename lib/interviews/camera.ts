import type { VideoMode } from "./modes";

// Pictures for the presence review. They are kept in the browser while the interview runs, sent once, and
// dropped. (The recording itself is separate, see recorder.ts.)
//   frames       - a picture every 20 seconds, up to 24 sent, each large enough to read expression.
//   full, deep   - a picture every 5 seconds, up to 48 sent.
// The whole interview is always covered: pictures are thinned evenly, never cut off at the end.

export type Frame = { t: number; image: string };

const PROFILE = {
  light: { every: 20000, keep: 180, send: 24, width: 640, quality: 0.65 },
  close: { every: 5000, keep: 600, send: 48, width: 512, quality: 0.55 },
};

export type FrameCapture = { stop: () => void; frames: () => Frame[] };

function thin(items: Frame[], target: number): Frame[] {
  if (items.length <= target) return items;
  const step = (items.length - 1) / (target - 1);
  return Array.from({ length: target }, (_, i) => items[Math.round(i * step)]);
}

export function startFrameCapture(video: HTMLVideoElement, mode: VideoMode): FrameCapture {
  const profile = mode === "frames" ? PROFILE.light : PROFILE.close;
  const shots: Frame[] = [];
  const canvas = document.createElement("canvas");
  const startedAt = Date.now();
  let stopped = false;

  const grab = () => {
    if (stopped || shots.length >= profile.keep) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;
    canvas.width = profile.width;
    canvas.height = Math.round((h / w) * profile.width);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    shots.push({ t: Math.round((Date.now() - startedAt) / 1000), image: canvas.toDataURL("image/jpeg", profile.quality) });
  };

  const first = window.setTimeout(grab, 3000);
  const timer = window.setInterval(grab, profile.every);
  return {
    stop: () => {
      if (stopped) return;
      grab();
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
    },
    frames: () => thin(shots, profile.send),
  };
}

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
