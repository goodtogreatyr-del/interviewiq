// Records the interview in the student's browser: their camera, their microphone and the interviewer's voice.
// Kept small on purpose (about 2 MB a minute) so it uploads over hostel wifi and stays under the 50 MB file limit.

const MAX_BYTES = 48 * 1024 * 1024;
const TYPES = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

export type Recording = { blob: Blob; mime: "video/webm" | "video/mp4"; seconds: number; cutShort: boolean };
export type Recorder = { addVoice: (stream: MediaStream) => void; finish: () => Promise<Recording | null> };

export function startRecorder(stream: MediaStream): Recorder | null {
  if (typeof MediaRecorder === "undefined") return null;
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return null;

  const context = new AudioContext();
  void context.resume().catch(() => {});
  const mix = context.createMediaStreamDestination();
  context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(mix);

  const recorder = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...mix.stream.getAudioTracks()]), {
    mimeType: type, videoBitsPerSecond: 220_000, audioBitsPerSecond: 32_000,
  });
  const parts: Blob[] = [];
  const startedAt = Date.now();
  let bytes = 0;
  let seconds = 0;
  let cutShort = false;
  const stopped = new Promise<void>((resolve) => { recorder.addEventListener("stop", () => resolve(), { once: true }); });

  recorder.ondataavailable = (event) => {
    if (!event.data.size) return;
    // the file is cut at the limit instead of being lost: an oversized upload would be refused as a whole
    if (bytes + event.data.size > MAX_BYTES) {
      cutShort = true;
      if (recorder.state !== "inactive") recorder.stop();
      return;
    }
    if (cutShort) return;
    parts.push(event.data);
    bytes += event.data.size;
    seconds = Math.round((Date.now() - startedAt) / 1000);
  };
  recorder.start(4000);

  return {
    addVoice: (voice) => {
      try { context.createMediaStreamSource(voice).connect(mix); } catch { /* the student's own side is still recorded */ }
    },
    finish: async () => {
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      void context.close().catch(() => {});
      if (!parts.length) return null;
      const mime = type.startsWith("video/mp4") ? "video/mp4" : "video/webm";
      return { blob: new Blob(parts, { type: mime }), mime, seconds, cutShort };
    },
  };
}
