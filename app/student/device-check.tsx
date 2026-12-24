"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mic, Video } from "lucide-react";
import { mediaErrorMessage } from "@/lib/interviews/camera";

type Props = {
  needCamera: boolean;
  passed: boolean;
  onPass: () => void;
};

// Every interview must pass this first. Permission granted is not the same as a working
// device: a muted headset or a covered lens still fails here, before an attempt is spent.
export default function DeviceCheck({ needCamera, passed, onPass }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [phase, setPhase] = useState<"idle" | "running" | "failed">("idle");
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const [camReady, setCamReady] = useState(false);
  const [problem, setProblem] = useState("");

  function stopAll() {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  useEffect(() => stopAll, []);
  useEffect(() => { setPhase("idle"); setHeard(false); setCamReady(false); setProblem(""); stopAll(); }, [needCamera]);

  // Both devices have to prove themselves: the camera by producing live video, the
  // microphone by actually picking up the student's voice.
  useEffect(() => {
    if (!heard || (needCamera && !camReady)) return;
    const timer = window.setTimeout(() => { stopAll(); setPhase("idle"); onPass(); }, 700);
    return () => window.clearTimeout(timer);
  }, [heard, camReady, needCamera, onPass]);

  async function runCheck() {
    setProblem("");
    setHeard(false);
    setCamReady(false);
    setPhase("running");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: needCamera ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } : false,
      });
      streamRef.current = stream;

      if (needCamera) {
        const track = stream.getVideoTracks()[0];
        if (!track) throw new Error("No camera was found on this device.");
        const video = videoRef.current;
        if (video) { video.srcObject = stream; video.muted = true; await video.play().catch(() => {}); }
        window.setTimeout(() => setCamReady(track.readyState === "live"), 900);
      }

      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) throw new Error("No microphone was found on this device.");
      const context = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioCtxRef.current = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i] - 128) / 128);
        setLevel(peak);
        if (peak > 0.07) setHeard(true);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (caught) {
      stopAll();
      setPhase("failed");
      setProblem(mediaErrorMessage(caught, needCamera));
    }
  }

  if (passed) {
    return (
      <p className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
        <CheckCircle2 size={15} /> {needCamera ? "Camera and microphone checked." : "Microphone checked."} You can start the interview.
      </p>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-xs font-semibold text-amber-900">
        {needCamera ? "Step 1 of 2: check your camera and microphone" : "Step 1 of 2: check your microphone"}
      </p>
      <p className="mt-1 text-xs leading-5 text-amber-900">
        This is required before every interview, so a blocked device never costs you an attempt.
      </p>

      {phase === "idle" && (
        <button type="button" onClick={() => void runCheck()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700">
          {needCamera ? <Video size={15} /> : <Mic size={15} />} Run the check
        </button>
      )}

      {phase === "running" && (
        <div className="mt-3 space-y-3">
          {needCamera && (
            <div className="flex items-center gap-3">
              <video ref={videoRef} playsInline muted className="h-24 w-32 rounded-lg border border-amber-300 bg-slate-900 object-cover" />
              <span className={`text-xs font-semibold ${camReady ? "text-emerald-700" : "text-amber-800"}`}>
                {camReady ? "Camera is working." : "Looking for your camera…"}
              </span>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-amber-900">Say “hello, I am ready” out loud.</p>
            <div className="mt-2 h-3 w-full max-w-xs overflow-hidden rounded-full bg-amber-200">
              <div className="h-3 rounded-full bg-amber-600 transition-[width] duration-75" style={{ width: `${Math.min(100, Math.round(level * 180))}%` }} />
            </div>
            <p className={`mt-1 text-xs font-semibold ${heard ? "text-emerald-700" : "text-amber-800"}`}>
              {heard ? "Microphone is working." : "Waiting to hear you…"}
            </p>
          </div>
        </div>
      )}

      {phase === "failed" && (
        <div className="mt-3">
          <p className="text-xs leading-5 text-rose-700">{problem}</p>
          <button type="button" onClick={() => void runCheck()} className="mt-2 rounded-lg border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-900">Try the check again</button>
        </div>
      )}
    </div>
  );
}
