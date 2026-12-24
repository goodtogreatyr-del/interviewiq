"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Bot, Maximize2, Minimize2 } from "lucide-react";

type Props = {
  active: boolean;
  connecting: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  voice: MediaStream | null;
  caption: { speaker: string; text: string } | null;
  message: string;
  interviewer: string;
  controls: ReactNode;
};

// The interview as a full-window video call. The student's <video> stays mounted all the time, because the
// recorder and the camera check hold on to it; only its surroundings change.
export default function InterviewStage({ active, connecting, videoRef, voice, caption, message, interviewer, controls }: Props) {
  const [large, setLarge] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const ring = useRef<HTMLSpanElement | null>(null);
  const big = active && large;

  // the page behind must not scroll under the call
  useEffect(() => {
    if (!big) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, [big]);

  // the interviewer's own voice moves the ring, so the student can see whose turn it is
  useEffect(() => {
    if (!active || !voice) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(voice).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let quietSince = Date.now();
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      if (ring.current) ring.current.style.transform = `scale(${1 + Math.min(0.35, peak * 0.9)})`;
      if (peak > 0.03) quietSince = Date.now();
      setSpeaking(Date.now() - quietSince < 600);
    }, 80);
    return () => { window.clearInterval(timer); void context.close().catch(() => {}); };
  }, [active, voice]);

  const status = connecting ? "Joining…" : speaking ? "Speaking" : "Listening to you";
  return (
    <div className={!active ? "hidden" : big ? "fixed inset-0 z-[80] flex flex-col gap-3 bg-slate-950 p-3 md:p-5" : "mt-5 flex flex-col gap-3 rounded-2xl bg-slate-950 p-3"}>
      <div className="flex items-center justify-between gap-3 px-1 text-white">
        <span className="text-sm font-semibold">{connecting ? "Your interview is starting…" : "Interview in progress · recording"}</span>
        <button type="button" onClick={() => setLarge((v) => !v)} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/20">{big ? <Minimize2 size={15} /> : <Maximize2 size={15} />}{big ? "Smaller view" : "Large view"}</button>
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-2 gap-3 md:grid-cols-2 md:grid-rows-1">
        <div className={`relative flex ${big ? "min-h-0" : "min-h-[180px]"} flex-col items-center justify-center overflow-hidden rounded-2xl bg-slate-800 ring-2 transition ${speaking ? "ring-indigo-400" : "ring-transparent"}`}>
          <span className="relative grid h-20 w-20 place-items-center md:h-40 md:w-40">
            <span ref={ring} className="absolute inset-0 rounded-full bg-indigo-500/30 transition-transform duration-100" />
            <span className="relative grid h-16 w-16 place-items-center rounded-full bg-indigo-600 text-white md:h-32 md:w-32"><Bot className="h-10 w-10 md:h-14 md:w-14" /></span>
          </span>
          <p className="mt-2 text-sm text-slate-300 md:mt-4" role="status">{status}</p>
          <span className="absolute bottom-3 left-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">{interviewer} · AI</span>
        </div>
        <div className={`relative ${big ? "min-h-0" : "min-h-[180px]"} overflow-hidden rounded-2xl bg-slate-900`}>
          <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
          <span className="absolute bottom-3 left-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">You</span>
        </div>
      </div>

      {message && <p role="alert" className="rounded-xl bg-amber-100 px-4 py-2 text-sm text-amber-950">{message}</p>}
      {caption && <p className="line-clamp-3 rounded-xl bg-white/10 px-4 py-3 text-base leading-7 text-white"><b className="text-indigo-300">{caption.speaker}:</b> {caption.text}</p>}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3">{controls}</div>
    </div>
  );
}
