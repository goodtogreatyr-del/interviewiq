"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type TranscriptLine = { speaker: "Interviewer" | "You"; text: string };

export default function HrVoiceInterview() {
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "ended">("idle");
  const [error, setError] = useState("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [muted, setMuted] = useState(false);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const interviewIdRef = useRef<string | null>(null);
  const supabase = createClient();

  useEffect(() => () => {
    channelRef.current?.close();
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function startInterview() {
    setError("");
    setStatus("connecting");
    try {
      // Request microphone access immediately while the server creates the short-lived session credential.
      // Running both tasks together avoids making the student wait for them sequentially.
      const [tokenResponse, stream] = await Promise.all([
        fetch("/api/interviews/hr/token", { method: "POST" }),
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
      ]);
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error(tokenData.error ?? "Could not authorize this interview.");
      }
      interviewIdRef.current = tokenData.interviewId;
      streamRef.current = stream;
      const peer = new RTCPeerConnection();
      peerRef.current = peer;
      const audio = new Audio();
      audio.autoplay = true;
      audioRef.current = audio;
      peer.ontrack = (event) => { audio.srcObject = event.streams[0]; };

      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      const channel = peer.createDataChannel("oai-events");
      channelRef.current = channel;
      channel.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === "response.output_audio_transcript.done" && payload.transcript) {
            setTranscript((items) => [...items, { speaker: "Interviewer", text: payload.transcript }]);
            if (interviewIdRef.current) void supabase.rpc("append_hr_interview_transcript", { p_session_id: interviewIdRef.current, p_speaker: "Interviewer", p_text: payload.transcript }).then(({ error }) => { if (error) setError("A transcript entry could not be saved. Please check your connection."); });
          }
          if (payload.type === "conversation.item.input_audio_transcription.completed" && payload.transcript) {
            setTranscript((items) => [...items, { speaker: "You", text: payload.transcript }]);
            if (interviewIdRef.current) void supabase.rpc("append_hr_interview_transcript", { p_session_id: interviewIdRef.current, p_speaker: "You", p_text: payload.transcript }).then(({ error }) => { if (error) setError("A transcript entry could not be saved. Please check your connection."); });
          }
          if (payload.type === "error") setError(payload.error?.message ?? "A voice session error occurred.");
        } catch {
          // Ignore non-JSON data-channel messages.
        }
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenData.clientSecret}`,
          "Content-Type": "application/sdp",
        },
        body: offer.sdp,
      });
      if (!sdpResponse.ok) throw new Error("OpenAI could not establish the voice connection. Please try again.");
      const answer = { type: "answer" as RTCSdpType, sdp: await sdpResponse.text() };
      await peer.setRemoteDescription(answer);

      channel.onopen = () => {
        channel.send(JSON.stringify({ type: "response.create" }));
        setStatus("live");
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "failed" || peer.connectionState === "disconnected") {
          setError("The voice connection was interrupted. You can end this session and try again.");
        }
      };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unable to start the interview.";
      setError(message);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      peerRef.current?.close();
      setStatus("idle");
    }
  }

  function endInterview() {
    if (interviewIdRef.current) {
      void supabase.rpc("complete_hr_interview_session", { p_session_id: interviewIdRef.current }).then(({ error }) => {
        if (error) setError("The interview ended, but its completion status could not be saved. Please contact your placement team.");
      });
    }
    interviewIdRef.current = null;
    channelRef.current?.close();
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peerRef.current = null;
    channelRef.current = null;
    streamRef.current = null;
    setStatus("ended");
  }

  function toggleMute() {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="font-semibold text-slate-900">Live HR practice interview</h3><p className="mt-1 text-sm text-slate-500">A voice-based practice session with one question at a time and adaptive follow-ups.</p></div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status === "live" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{status === "live" ? "Live" : status === "connecting" ? "Connecting" : status === "ended" ? "Ended" : "Ready"}</span>
      </div>
      {status === "idle" && <button onClick={startInterview} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"><Mic size={17}/> Allow microphone & start HR interview</button>}
      {status === "connecting" && <p className="mt-5 text-sm text-slate-600">Connecting securely to the voice interviewer…</p>}
      {status === "live" && <div className="mt-5 flex flex-wrap gap-3"><button onClick={toggleMute} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">{muted ? <MicOff size={17}/> : <Mic size={17}/>} {muted ? "Unmute microphone" : "Mute microphone"}</button><button onClick={endInterview} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white"><PhoneOff size={17}/> End interview</button><span className="inline-flex items-center gap-2 text-sm text-slate-500"><Volume2 size={17}/> Speak naturally; you can interrupt the interviewer.</span></div>}
      {status === "ended" && <p className="mt-5 text-sm text-slate-600">This voice session has ended. Your interview transcript is being saved securely. Your assessment report will be generated in a later step.</p>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {transcript.length > 0 && <div className="mt-5 max-h-72 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4"><h4 className="text-sm font-semibold text-slate-800">Live conversation captions</h4>{transcript.map((line, index) => <p key={index} className="text-sm leading-6 text-slate-700"><strong>{line.speaker}:</strong> {line.text}</p>)}</div>}
      <p className="mt-4 text-xs leading-5 text-slate-400">Practice only. This connection test does not produce a score or hiring recommendation. Your voice is sent to OpenAI to provide the live conversation.</p>
    </section>
  );
}
