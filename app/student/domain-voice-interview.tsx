"use client";

import { useEffect, useRef, useState } from "react";
import KpiLabel from "@/components/kpi-label";
import VideoSetup, { UploadStatus } from "./video-setup";
import { useVideoInterview } from "./use-video-interview";
import VideoReport from "@/components/video-report";
import InterviewStage from "./interview-stage";
import { INTERVIEWERS } from "@/lib/interviews/interviewers";
import EndControls, { TooShort } from "./end-controls";
import { createAnswerTracker, MIN_ANSWERS } from "@/lib/interviews/last-answer";
import { mediaErrorMessage } from "@/lib/interviews/camera";
import { CONNECTION_HELP, createInterviewPeer, waitForIceGathering } from "@/lib/interviews/webrtc";
import { Mic, MicOff, Volume2, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type TranscriptLine = { speaker: "Interviewer" | "You"; text: string };
type Evidence = { competency: string; speaker: "You"; quote: string; interpretation: string };
type Assessment = {
  overall_score: number;
  rubric_scores: Record<string, number>;
  feedback: string;
  strengths: string[];
  improvement_areas: string[];
  evidence: Evidence[];
  recommendations: string[];
};

const rubricLabels: Record<string, string> = {
  conceptual_knowledge: "Conceptual knowledge",
  business_application: "Business application",
  analytical_reasoning: "Analytical reasoning",
  problem_solving: "Problem-solving",
  industry_awareness: "Industry awareness",
  commercial_judgment: "Commercial judgment",
  communication_clarity: "Communication clarity",
  ethical_business_judgment: "Ethical business judgment",
};

export default function DomainVoiceInterview({
  specialization,
  industry,
  specializationOther = "",
  industryOther = "",
  practiceMode = "standard",
  targetRole = "",
  targetCompany = "",
  jobDescription = "",
  targetedReady = true,
  consentAccepted,
  onBlockedStart,
}: {
  specialization: string;
  industry: string;
  specializationOther?: string;
  industryOther?: string;
  practiceMode?: "standard" | "company_role" | "job_description";
  targetRole?: string;
  targetCompany?: string;
  jobDescription?: string;
  targetedReady?: boolean;
  consentAccepted: boolean;
  onBlockedStart?: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "ending" | "ended">("idle");
  const [error, setError] = useState("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [muted, setMuted] = useState(false);
  const [interviewId, setInterviewId] = useState<string | null>(null);
  const [assessing, setAssessing] = useState(false);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const domainLabel = specialization === "Other" && specializationOther ? specializationOther : specialization;
  const industryLabel = industry === "Other" && industryOther ? industryOther : industry;
  const targetLabel = practiceMode === "standard" || !targetRole ? "" : `${targetRole}${targetCompany ? ` at ${targetCompany}` : ""}`;
  const [activeContext, setActiveContext] = useState({ specialization: domainLabel, industry: industryLabel, targetLabel });
  const displayContext = status === "idle" ? { specialization: domainLabel, industry: industryLabel, targetLabel } : activeContext;

  const video = useVideoInterview();
  const trackerRef = useRef(createAnswerTracker());
  const endingRef = useRef(false);
  const answers = transcript.filter((line) => line.speaker === "You" && line.text.trim()).length;
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const interviewIdRef = useRef<string | null>(null);
  const transcriptWritesRef = useRef<Promise<void>>(Promise.resolve());
  const transcriptSaveFailedRef = useRef(false);
  const supabase = createClient();

  useEffect(() => () => {
    video.dispose();
    channelRef.current?.close();
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function saveTranscriptLine(speaker: TranscriptLine["speaker"], text: string) {
    setTranscript((items) => [...items, { speaker, text }]);
    const sessionId = interviewIdRef.current;
    if (!sessionId) return;

    transcriptWritesRef.current = transcriptWritesRef.current
      .then(async () => {
        const { error: saveError } = await supabase.rpc("append_domain_interview_transcript", {
          p_session_id: sessionId,
          p_speaker: speaker,
          p_text: text,
        });
        if (saveError) throw saveError;
      })
      .catch((saveError) => {
        transcriptSaveFailedRef.current = true;
        console.error("Domain transcript persistence failed:", saveError);
        setError("A transcript entry could not be saved. End this session and contact your placement team before generating a report.");
      });
  }

  async function startInterview() {
    if (!targetedReady) {
      setError("Complete the role details above before starting a targeted interview.");
      return;
    }
    const selectedContext = { specialization, industry, specializationOther, industryOther };
    setActiveContext({ specialization: domainLabel, industry: industryLabel, targetLabel });
    setError("");
    setAssessment(null);
    setTranscript([]);
    setMuted(false);
    transcriptSaveFailedRef.current = false;
    announceCurrentSession(null);
    setStatus("connecting");
    endingRef.current = false;
    trackerRef.current.reset();

    try {
      const [tokenResponse, stream] = await Promise.all([
        fetch("/api/interviews/domain/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...selectedContext, practiceMode, targetRole, targetCompany, jobDescription, consentAccepted, interviewer: video.interviewer }),
        }),
        navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: video.constraints,
        }),
      ]);

      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || typeof tokenData.clientSecret !== "string" || typeof tokenData.interviewId !== "string") {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error(tokenData.error ?? "Could not authorize this domain interview.");
      }

      interviewIdRef.current = tokenData.interviewId;
      setInterviewId(tokenData.interviewId);
      transcriptWritesRef.current = Promise.resolve();
      streamRef.current = stream;

      const peer = createInterviewPeer(tokenData.iceServers);
      peerRef.current = peer;
      const remoteAudio = new Audio();
      remoteAudio.autoplay = true;
      peer.ontrack = (event) => { remoteAudio.srcObject = event.streams[0]; video.addVoice(event.streams[0]); };
      // only the microphone goes to the interviewer
      stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream));
      await video.begin(stream, tokenData.interviewId);

      const channel = peer.createDataChannel("oai-events");
      channelRef.current = channel;
      channel.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          trackerRef.current.onEvent(payload);
          if (payload.type === "response.output_audio_transcript.done" && payload.transcript) {
            saveTranscriptLine("Interviewer", payload.transcript);
          }
          if (payload.type === "conversation.item.input_audio_transcription.completed" && payload.transcript) {
            saveTranscriptLine("You", payload.transcript);
          }
          if (payload.type === "error" && !endingRef.current) {
            setError(payload.error?.message ?? "A voice session error occurred.");
          }
        } catch {
          // Ignore non-JSON data-channel messages.
        }
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForIceGathering(peer);
      const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenData.clientSecret}`,
          "Content-Type": "application/sdp",
        },
        body: peer.localDescription?.sdp ?? offer.sdp,
      });

      if (!sdpResponse.ok) {
        throw new Error("The voice service could not establish the domain interview. Please try again.");
      }

      await peer.setRemoteDescription({
        type: "answer" as RTCSdpType,
        sdp: await sdpResponse.text(),
      });

      channel.onopen = () => {
        channel.send(JSON.stringify({ type: "response.create" }));
        setStatus("live");
      };

      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "failed" || peer.connectionState === "disconnected") {
          setError(peer.connectionState === "failed" ? CONNECTION_HELP : "The voice connection was interrupted. End this session and retry when your connection is stable.");
        }
      };
    } catch (caught) {
      setError(mediaErrorMessage(caught, video.mode !== "audio"));
      video.dispose();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      peerRef.current?.close();
      channelRef.current?.close();
      streamRef.current = null;
      peerRef.current = null;
      channelRef.current = null;
      setStatus("idle");
    }
  }

  function announceCurrentSession(id: string | null) {
    window.dispatchEvent(new CustomEvent("interviewiq:domain-session-current", { detail: { interviewId: id } }));
  }

  async function endInterview() {
    if (!interviewIdRef.current || endingRef.current) return;
    endingRef.current = true;
    const endedId = interviewIdRef.current;

    setStatus("ending");
    // silence both sides, then keep the line open just long enough for the last answer to arrive
    peerRef.current?.getSenders().forEach((sender) => { if (sender.track) sender.track.enabled = false; });
    peerRef.current?.getReceivers().forEach((receiver) => { receiver.track.enabled = false; });
    await Promise.all([trackerRef.current.settle(channelRef.current), video.finish()]);
    channelRef.current?.close();
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peerRef.current = null;
    channelRef.current = null;
    streamRef.current = null;

    try {
      await transcriptWritesRef.current;
      const { error: completeError } = await supabase.rpc("complete_domain_interview_session", {
        p_session_id: interviewIdRef.current,
      });
      if (completeError) throw completeError;
      interviewIdRef.current = null;
      setStatus("ended");
      announceCurrentSession(endedId);
      if (transcriptSaveFailedRef.current) {
        setError("The session was completed, but at least one transcript entry could not be saved. The assessment may be incomplete.");
      }
    } catch (caught) {
      console.error("Domain interview completion failed:", caught);
      setError("The interview ended, but completion could not be confirmed. Please contact your placement team before generating a report.");
      setStatus("ended");
      announceCurrentSession(endedId);
    }
    void video.save();
  }

  function startAnotherInterview() {
    if (status !== "ended" || assessing || video.upload === "uploading") return;
    interviewIdRef.current = null;
    transcriptWritesRef.current = Promise.resolve();
    transcriptSaveFailedRef.current = false;
    video.reset();
    setInterviewId(null);
    setTranscript([]);
    setAssessment(null);
    setError("");
    setMuted(false);
    setActiveContext({ specialization: domainLabel, industry: industryLabel, targetLabel });
    announceCurrentSession(null);
    setStatus("idle");
  }

  async function generateAssessment() {
    if (!interviewId) return;
    setError("");
    setAssessing(true);
    try {
      const response = await fetch("/api/interviews/domain/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not generate the domain assessment.");
      setAssessment(data.assessment);
      if (data.reportId) await video.review(data.reportId);
      window.dispatchEvent(new Event("interviewiq:domain-report-saved"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Domain assessment generation failed.");
    } finally {
      setAssessing(false);
    }
  }

  function toggleMute() {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  }

  const controls = (
    <>
      <button onClick={toggleMute} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">{muted ? <MicOff size={17} /> : <Mic size={17} />}{muted ? "Unmute microphone" : "Mute microphone"}</button>
        <EndControls answers={answers} onEnd={() => void endInterview()} />
        <span className="inline-flex items-center gap-2 text-sm text-slate-500"><Volume2 size={17} /> Work through each question naturally; you can interrupt the interviewer.</span>
    </>
  );

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">Live domain practice interview</h3>
          <p className="mt-1 text-sm text-slate-500">Adaptive questions for {displayContext.specialization} in the {displayContext.industry} industry track{displayContext.targetLabel ? <>, tailored to <strong>{displayContext.targetLabel}</strong></> : ""}.</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status === "live" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
          {status === "live" ? "Live" : status === "connecting" ? "Connecting" : status === "ending" ? "Saving" : status === "ended" ? "Ended" : "Ready"}
        </span>
      </div>

      {status === "idle" && <VideoSetup video={video} />}
      {status === "idle" && <button onClick={() => { if (!consentAccepted || !targetedReady) { onBlockedStart?.(); return; } void startInterview(); }} disabled={!video.ready} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><Mic size={17} /> Start domain interview</button>}
      {status === "connecting" && <div role="status" aria-live="polite" className="mt-5 flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4"><span className="mt-1.5 h-3 w-3 shrink-0 animate-pulse rounded-full bg-indigo-500" /><div><p className="text-sm font-semibold text-indigo-900">Hang on, your interview is starting in a few seconds…</p><p className="mt-1 text-sm leading-5 text-indigo-800">Allow microphone access if your browser asks. When the interviewer greets you, answer naturally.</p></div></div>}
      {status === "live" && video.mode === "audio" && <div className="mt-5 flex flex-wrap items-center gap-3">{controls}</div>}
      <InterviewStage active={video.mode !== "audio" && (status === "connecting" || status === "live")} connecting={status === "connecting"} videoRef={video.videoRef} voice={video.voice} interviewer={INTERVIEWERS[video.interviewer].label} caption={transcript.at(-1) ?? null} message={error || video.notice} controls={status === "live" ? controls : <span className="text-sm text-slate-600">Look at the camera and sit comfortably. The interviewer will greet you in a few seconds.</span>} />
      {status === "ending" && <p className="mt-5 text-sm text-slate-600">Saving transcript entries and completing your domain interview…</p>}
      {status === "ended" && <div className="mt-5">
        {answers < MIN_ANSWERS ? <TooShort answers={answers} /> : <p className="text-sm text-slate-600">Your domain interview has ended. Generate your practice assessment when ready.</p>}
        <div className="mt-4 flex flex-wrap gap-3">
          {answers >= MIN_ANSWERS && <button onClick={generateAssessment} disabled={assessing || !!assessment || transcriptSaveFailedRef.current} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"><Sparkles size={17} />{assessing ? "Generating assessment…" : assessment ? "Assessment generated" : "Generate my domain assessment"}</button>}
          <button onClick={startAnotherInterview} disabled={assessing || video.upload === "uploading"} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Start another interview</button>
        </div>
      </div>}

      {status === "ended" && <UploadStatus video={video} />}
      {status === "live" && video.notice && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{video.notice}</p>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      {assessment && <div className="mt-6 space-y-5 border-t border-slate-200 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-sm font-semibold text-slate-500">Domain practice readiness indicator</p><p className="mt-1 text-xs text-slate-400">{displayContext.specialization} · {displayContext.industry}{displayContext.targetLabel ? ` · ${displayContext.targetLabel}` : ""} · Practice feedback only</p></div>
          <div className="text-right"><span className="text-4xl font-bold text-indigo-700">{assessment.overall_score}</span><span className="text-sm text-slate-500"> / 100</span></div>
        </div>
        <p className="text-sm leading-6 text-slate-700">{assessment.feedback}</p>
        <div>
          <h4 className="font-semibold text-slate-900">Domain competency scores</h4>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {Object.entries(assessment.rubric_scores).map(([key, score]) => <div key={key} className="rounded-xl bg-slate-50 p-3">
              <div className="flex justify-between gap-3 text-sm"><KpiLabel k={key} label={rubricLabels[key] ?? key} className="text-slate-700" /><strong className="text-slate-900">{score}/100</strong></div>
              <div className="mt-2 h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-indigo-600" style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></div>
            </div>)}
          </div>
        </div>
        {interviewId && (video.recording || video.presence) && <VideoReport interviewId={interviewId} mode={video.mode} presence={video.presence?.data ?? null} overall={video.presence?.overall ?? null} recording={video.recording} hasReport />}
        <div className="grid gap-4 sm:grid-cols-2">
        <div><h4 className="font-semibold text-slate-900">Strengths</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{assessment.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
          <div><h4 className="font-semibold text-slate-900">Areas to improve</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{assessment.improvement_areas.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
        </div>
        {assessment.evidence.length > 0 && <div><h4 className="font-semibold text-slate-900">Transcript evidence</h4><div className="mt-2 space-y-3">{assessment.evidence.map((item, index) => <blockquote key={index} className="rounded-xl border-l-2 border-indigo-400 bg-slate-50 p-3 text-sm"><p className="font-semibold text-slate-800">{rubricLabels[item.competency] ?? item.competency}</p><p className="mt-1 italic text-slate-700">“{item.quote}”</p><p className="mt-1 text-slate-600">{item.interpretation}</p></blockquote>)}</div></div>}
        <div><h4 className="font-semibold text-slate-900">Recommended next steps</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{assessment.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
        <p className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-400">Scores reflect evidence in this practice conversation. They do not measure accent, personality, employability or future job performance and must not be used as standalone hiring decisions.</p>
      </div>}

      {transcript.length > 0 && <div className="mt-5 max-h-72 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4">
        <h4 className="text-sm font-semibold text-slate-800">Live conversation captions</h4>
        {transcript.map((line, index) => <p key={index} className="text-sm leading-6 text-slate-700"><strong>{line.speaker}:</strong> {line.text}</p>)}
      </div>}
    </section>
  );
}
