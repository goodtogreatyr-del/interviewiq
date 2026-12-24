"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { startFrameCapture, type FrameCapture } from "@/lib/interviews/camera";
import { startRecorder, type Recorder, type Recording } from "@/lib/interviews/recorder";
import { RECORDING_FIELDS, type InterviewMode, type RecordingInfo } from "@/lib/interviews/modes";
import type { InterviewerId } from "@/lib/interviews/interviewers";
import type { PresenceData } from "@/lib/interviews/presence";

type UploadState = "idle" | "uploading" | "saved" | "failed";

// Everything about the camera in one place, shared by the HR and the Domain interview.
export function useVideoInterview() {
  const [mode, setModeState] = useState<InterviewMode>("audio");
  const [modes, setModes] = useState<InterviewMode[]>(["audio", "frames"]);
  const [consent, setConsent] = useState(false);
  const [deviceOk, setDeviceOk] = useState(false);
  const [upload, setUpload] = useState<UploadState>("idle");
  const [notice, setNotice] = useState("");
  const [recording, setRecording] = useState<RecordingInfo | null>(null);
  const [presence, setPresence] = useState<{ data: PresenceData; overall: number } | null>(null);
  const [interviewer, setInterviewer] = useState<InterviewerId>("female");
  const [canChooseInterviewer, setCanChooseInterviewer] = useState(false);
  const [voice, setVoice] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const capture = useRef<FrameCapture | null>(null);
  const recorder = useRef<Recorder | null>(null);
  const finished = useRef<Promise<Recording | null>>(Promise.resolve(null));
  const uploading = useRef<Promise<void>>(Promise.resolve());
  const interview = useRef("");
  const active = useRef(false);

  useEffect(() => {
    void createClient().rpc("get_my_interviewer").then(({ data }) => {
      setCanChooseInterviewer(data === "student_choice");
      if (data === "male" || data === "female") setInterviewer(data);
    });
  }, []);

  useEffect(() => {
    void createClient().rpc("get_my_interview_quota").then(({ data }) => {
      const allowed = (data as { video_modes?: InterviewMode[] } | null)?.video_modes;
      if (Array.isArray(allowed)) setModes(["audio", ...allowed]);
    });
  }, []);

  // closing the tab during the upload would lose the video
  useEffect(() => {
    if (upload !== "uploading") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [upload]);

  function setMode(next: InterviewMode) {
    setModeState(next);
    setDeviceOk(false);
    setNotice("");
  }

  const constraints = mode === "audio" ? false as const : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 }, facingMode: "user" };

  // A problem with the camera must never cost the student the interview: it continues as a voice interview.
  async function begin(stream: MediaStream, interviewId: string) {
    interview.current = interviewId;
    active.current = false;
    if (mode === "audio" || !stream.getVideoTracks().length) return;
    const { error } = await createClient().rpc("set_interview_media", { p_interview: interviewId, p_mode: mode, p_camera_consent: consent });
    if (error) {
      stream.getVideoTracks().forEach((t) => t.stop());
      setNotice(`${error.message}. This interview continues as voice only.`);
      return;
    }
    active.current = true;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      video.muted = true;
      await video.play().catch(() => {});
      capture.current = startFrameCapture(video, mode);
    }
    try { recorder.current = startRecorder(stream); } catch { recorder.current = null; }
    if (!recorder.current) setNotice("This browser cannot record video. Your camera is still reviewed, but there will be no video to watch later. Chrome works best.");
  }

  // call before the camera is switched off, so the last seconds are kept
  async function finish() {
    capture.current?.stop();
    finished.current = recorder.current?.finish() ?? Promise.resolve(null);
    recorder.current = null;
    await finished.current.catch(() => null);
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function save(): Promise<void> {
    uploading.current = (async () => {
      const clip = await finished.current.catch(() => null);
      if (!clip || !active.current) return;
      setUpload("uploading");
      try {
        const supabase = createClient();
        const { data: row, error: rowError } = await supabase.from("interview_sessions").select("college_id, student_id").eq("id", interview.current).single();
        if (rowError || !row) throw new Error("interview not found");
        const path = `${row.college_id}/${row.student_id}/${interview.current}.${clip.mime === "video/mp4" ? "mp4" : "webm"}`;
        const { error: uploadError } = await supabase.storage.from("interview-videos").upload(path, clip.blob, { contentType: clip.mime, upsert: false });
        // "already exists" means an earlier try got through and only the last step is missing
        if (uploadError && !/exist|duplicate/i.test(uploadError.message)) throw uploadError;
        const { error: registerError } = await supabase.rpc("register_interview_recording", { p_interview: interview.current, p_path: path, p_mime: clip.mime, p_duration: clip.seconds });
        if (registerError) throw registerError;
        const { data: saved } = await supabase.from("interview_recordings").select(RECORDING_FIELDS).eq("interview_id", interview.current).maybeSingle();
        setRecording(saved as RecordingInfo | null);
        setUpload("saved");
        window.dispatchEvent(new Event("interviewiq:video-saved"));
        if (clip.cutShort) setNotice("The interview was very long, so the video keeps only the first part.");
      } catch (caught) {
        setUpload("failed");
        void fetch("/api/client-error", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ area: "video-upload", message: (caught as { message?: string })?.message ?? "Upload failed" }),
        }).catch(() => {});
      }
    })();
    return uploading.current;
  }

  async function review(reportId: string) {
    const frames = capture.current?.frames() ?? [];
    if (active.current && frames.length >= 2) {
      try {
        const response = await fetch("/api/interviews/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId, frames }) });
        const result = await response.json();
        if (response.ok) setPresence({ data: result.presence, overall: result.overall });
        else setNotice(result.error ?? "The camera review could not be completed.");
      } catch {
        setNotice("The camera review could not be completed. Your spoken-answer report is saved.");
      }
    }
    await uploading.current;
  }

  function reset() {
    capture.current?.stop();
    capture.current = null;
    recorder.current = null;
    finished.current = Promise.resolve(null);
    active.current = false;
    setUpload("idle");
    setNotice("");
    setRecording(null);
    setPresence(null);
    setDeviceOk(false);
    setVoice(null);
  }

  function dispose() {
    capture.current?.stop();
    void recorder.current?.finish();
  }

  return {
    interviewer, setInterviewer, canChooseInterviewer, mode, setMode, modes, consent, setConsent, deviceOk, setDeviceOk, upload, notice, recording, presence, videoRef, constraints,
    ready: deviceOk && (mode === "audio" || consent),
    begin, voice, addVoice: (stream: MediaStream) => { setVoice(stream); recorder.current?.addVoice(stream); }, finish, save, review, reset, dispose,
  };
}
export type VideoInterview = ReturnType<typeof useVideoInterview>;
