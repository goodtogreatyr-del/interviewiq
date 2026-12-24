"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Play } from "lucide-react";

// Opens one saved interview on request. The private link is fetched only when somebody presses play.
export default function VideoPlayer({ recordingId, label, jump }: { recordingId: string; label: string; jump?: { at: number; n: number } }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLVideoElement | null>(null);
  const target = useRef<number | null>(null);
  const sized = useRef(false);

  async function open() {
    if (url || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/interviews/recordings/${recordingId}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The video could not be opened.");
      setUrl(data.url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The video could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  function goTo(seconds: number) {
    const video = ref.current;
    if (!video || !sized.current) { target.current = seconds; return; }
    video.currentTime = seconds;
    void video.play().catch(() => {});
  }

  useEffect(() => {
    if (!jump) return;
    void open();
    goTo(jump.at);
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.n]);

  // Browser recordings carry no length, so the seek bar would not work. Jumping far past the end makes the
  // browser work the length out; then we return to the start, or to the moment that was asked for.
  function ready() {
    sized.current = true;
    const at = target.current ?? 0;
    target.current = null;
    const video = ref.current;
    if (!video) return;
    video.currentTime = at;
    if (at > 0) void video.play().catch(() => {});
  }
  function onMetadata() {
    const video = ref.current;
    if (!video) return;
    if (Number.isFinite(video.duration)) { ready(); return; }
    const done = () => {
      if (!Number.isFinite(video.duration)) return;
      video.removeEventListener("durationchange", done);
      ready();
    };
    video.addEventListener("durationchange", done);
    video.currentTime = 1e7;
  }

  if (url) return <video ref={ref} src={url} controls playsInline preload="metadata" onLoadedMetadata={onMetadata} onError={() => { setUrl(""); setError("The video link has expired. Press play again."); sized.current = false; }} aria-label={label} className="w-full max-w-xl rounded-xl bg-slate-900" />;
  return (
    <div>
      <button type="button" onClick={() => void open()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-left text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60">
        {busy ? <LoaderCircle size={16} className="shrink-0 animate-spin" /> : <Play size={16} className="shrink-0" />} {label}
      </button>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{error}</p>}
    </div>
  );
}
