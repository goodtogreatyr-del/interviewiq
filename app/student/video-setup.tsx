"use client";

import DeviceCheck from "./device-check";
import type { VideoInterview } from "./use-video-interview";
import { INTERVIEWERS, type InterviewerId } from "@/lib/interviews/interviewers";
import { MODE_LABELS, MODE_NOTES, RECORDING_DAYS } from "@/lib/interviews/modes";

// Choose a mode, agree to the recording, pass the device check. Modes the placement team has not enabled are not shown.
export default function VideoSetup({ video }: { video: VideoInterview }) {
  return (
    <>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-800">How do you want to practise?</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {video.modes.map((m) => (
            <button key={m} type="button" onClick={() => video.setMode(m)} aria-pressed={video.mode === m}
              className={`rounded-xl border bg-white p-3 text-left ${video.mode === m ? (m === "audio" ? "border-indigo-500 ring-2 ring-indigo-100" : "border-violet-500 ring-2 ring-violet-100") : "border-slate-200 hover:border-slate-300"}`}>
              <span className="text-sm font-semibold text-slate-900">{MODE_LABELS[m]}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-500">{MODE_NOTES[m]}</span>
            </button>
          ))}
        </div>
        {video.canChooseInterviewer && <>
        <p className="mt-4 text-sm font-semibold text-slate-800">Who should interview you?</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(Object.keys(INTERVIEWERS) as InterviewerId[]).map((id) => (
            <button key={id} type="button" onClick={() => video.setInterviewer(id)} aria-pressed={video.interviewer === id}
              className={`rounded-xl border bg-white px-3 py-2.5 text-left text-sm font-semibold text-slate-900 ${video.interviewer === id ? "border-indigo-500 ring-2 ring-indigo-100" : "border-slate-200 hover:border-slate-300"}`}>{INTERVIEWERS[id].label}</button>
          ))}
        </div>
        </>}
        {video.mode !== "audio" && (
          <label className="mt-3 flex items-start gap-3 rounded-xl bg-violet-50 p-3 text-xs leading-5 text-violet-900">
            <input type="checkbox" checked={video.consent} onChange={(e) => video.setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            <span><b>I agree to be recorded.</b> The video and sound of this interview are saved for {RECORDING_DAYS} days, then deleted automatically. During that time you and your college placement team can watch it. {video.mode === "deep" ? "The recording is" : "Pictures from it are"} sent to an AI service for feedback. Looks, accent, gender, age and background are never scored.</span>
          </label>
        )}
      </div>
      <DeviceCheck needCamera={video.mode !== "audio"} passed={video.deviceOk} onPass={() => video.setDeviceOk(true)} />
      {video.deviceOk && video.mode !== "audio" && !video.consent && <p className="mt-3 text-xs font-semibold text-amber-800">Tick “I agree to be recorded” above to start.</p>}
    </>
  );
}

export function UploadStatus({ video }: { video: VideoInterview }) {
  return (
    <>
      {video.upload === "uploading" && <p role="status" className="mt-4 rounded-xl bg-violet-50 p-3 text-sm text-violet-900">Saving your interview video. Keep this page open until it finishes.</p>}
      {video.upload === "saved" && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Your interview video is saved for {RECORDING_DAYS} days.</p>}
      {video.upload === "failed" && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">The video could not be saved. Check your internet. <button type="button" onClick={() => void video.save()} className="ml-2 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold">Try saving again</button></p>}
      {video.notice && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{video.notice}</p>}
    </>
  );
}
