"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { Bot, Download, LoaderCircle, MessageCircle, Send, ShieldCheck, Sparkles, X } from "lucide-react";

import VideoPlayer from "./video-player";

type Role = "student" | "placement_staff" | "placement_head" | "college_admin";
type Message = { role: "user" | "assistant"; content: string };

const VIDEO_MARK = /\[\[video:([0-9a-f-]{36})\|([^\]]*)\]\]/g;
function split(content: string) {
  return { text: content.replace(VIDEO_MARK, "").trim(), videos: [...content.matchAll(VIDEO_MARK)].map((m) => ({ id: m[1], label: m[2] })) };
}

const PROMPTS: Record<Role, string[]> = {
  student: [
    "Summarize my latest interview and tell me what to improve.",
    "Show me the video of my last interview.",
    "What are my strongest and weakest competencies?",
    "Compare my HR and Domain interview reports.",
    "Prepare an Excel report of my interview history.",
  ],
  placement_staff: [
    "Show the top students in my assigned batches by latest report score.",
    "Which competencies need the most improvement?",
    "Show the latest interview videos.",
    "Find completed interviews awaiting assessment reports in my assigned batches.",
    "Compare HR and Domain assessment performance.",
    "Prepare an Excel report for my authorized student records.",
  ],
  placement_head: [
    "Summarize our college interview activity and assessment coverage.",
    "Show the latest interview videos.",
    "Show the top 10 students by latest assessment score in the last 90 days.",
    "Which competencies have the lowest average scores?",
    "List completed interviews that are still awaiting assessment.",
    "Prepare the placement analytics Excel report.",
  ],
  college_admin: [
    "Summarize college interview activity and assessment coverage.",
    "Show the latest interview videos.",
    "Compare HR and Domain assessment performance.",
    "Show students with the highest latest assessment scores.",
    "Prepare an Excel report for the college.",
  ],
};

const ROLE_LABELS: Record<Role, string> = {
  student: "Student Copilot",
  placement_staff: "Placement Copilot · Assigned batches",
  placement_head: "Placement Head Copilot",
  college_admin: "College Admin Copilot",
};

export default function CopilotLauncher() {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailAddress, setEmailAddress] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const tailRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/copilot", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Copilot access is unavailable.");
        if (active) {
          setRole(data.role as Role);
          setConversationId(typeof data.conversationId === "string" ? data.conversationId : null);
          setEmailConfigured(data.emailConfigured === true);
          setEmailVerified(data.emailVerified === true);
          setEmailAddress(typeof data.email === "string" ? data.email : null);
          setMessages(Array.isArray(data.messages) ? data.messages.filter((item: Message) => item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string") : []);
        }
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Copilot access is unavailable.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (open) {
      tailRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      inputRef.current?.focus();
    }
  }, [messages, open, busy]);

  async function sendMessage(content: string) {
    const text = content.trim();
    if (!text || busy || !role) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, conversationId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Copilot could not answer that question.");
      if (typeof data.conversationId === "string") setConversationId(data.conversationId);
      setMessages((current) => [...current, { role: "assistant", content: String(data.answer ?? "I could not prepare an answer.") }]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Copilot could not answer that question.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadWorkbook() {
    if (exporting) return;
    setExporting(true);
    setError("");
    try {
      const response = await fetch("/api/copilot/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "Workbook generation failed.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = role === "student" ? "INTERVIEWIQ-my-interview-report.xlsx" : "INTERVIEWIQ-placement-analysis.xlsx";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setMessages((current) => [...current, { role: "assistant", content: "Your Excel workbook has been generated and downloaded. It contains only records visible to your account. Please review the reporting scope and methodology in the workbook before sharing it." }]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Workbook generation failed.");
    } finally {
      setExporting(false);
    }
  }

  async function emailWorkbook() {
    if (emailing || !emailConfigured || !emailVerified || !emailAddress || !role) return;
    setEmailing(true);
    setError("");
    try {
      const exportResponse = await fetch("/api/copilot/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!exportResponse.ok) {
        const data = await exportResponse.json();
        throw new Error(data.error ?? "Workbook generation failed.");
      }
      const blob = await exportResponse.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
      }
      const workbookBase64 = btoa(binary);
      const filename = role === "student" ? "INTERVIEWIQ-my-interview-report.xlsx" : "INTERVIEWIQ-placement-analysis.xlsx";
      const response = await fetch("/api/copilot/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true, filename, workbookBase64 }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Email submission failed.");
      setMessages((current) => [...current, { role: "assistant", content: `Your Excel report has been submitted to the email provider for delivery to ${data.recipient}. Check your inbox and spam folder. The provider accepted the message; final inbox delivery depends on the recipient mail service.` }]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not email your workbook.");
    } finally {
      setEmailing(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(draft);
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-[70]">
      {open && (
        <section className="mb-3 flex h-[min(720px,calc(100dvh-110px))] w-[min(440px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl" aria-label="INTERVIEWIQ Copilot">
          <header className="flex items-center justify-between gap-3 bg-slate-950 px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500"><Bot size={21}/></div>
              <div>
                <h2 className="text-sm font-bold">INTERVIEWIQ Copilot</h2>
                <p className="mt-0.5 text-[11px] text-slate-300">{role ? ROLE_LABELS[role] : "Checking access…"}</p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close Copilot" className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"><X size={19}/></button>
          </header>

          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500">
            <ShieldCheck size={14} className="text-emerald-600"/>
            Answers use records your account is authorized to access.
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div>
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><Sparkles size={16} className="text-indigo-600"/> What can I help you with?</div>
                <p className="mb-4 text-xs leading-5 text-slate-500">Ask about interview records, report summaries, competency insights or request an Excel workbook.</p>
                <div className="space-y-2">
                  {(role ? PROMPTS[role] : PROMPTS.student).map((prompt) => (
                    <button key={prompt} type="button" onClick={() => void sendMessage(prompt)} disabled={!role || busy} className="block w-full rounded-xl border border-slate-200 px-3 py-3 text-left text-xs leading-5 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-50">{prompt}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, index) => (
              <div key={index} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={message.role === "user" ? "max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-4 py-3 text-sm leading-6 text-white" : "max-w-[94%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3 text-sm leading-6 text-slate-800"}>
                  {message.role === "user" ? message.content : split(message.content).text}
                  {message.role === "assistant" && split(message.content).videos.length > 0 && <div className="mt-3 space-y-2">{split(message.content).videos.map((v) => <VideoPlayer key={v.id} recordingId={v.id} label={v.label} />)}</div>}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle size={15} className="animate-spin"/> Checking authorized records…</div>}
            <div ref={tailRef}/>
          </div>

          {error && <p role="alert" className="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

          <div className="border-t border-slate-100 bg-white p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => void downloadWorkbook()} disabled={!role || exporting || busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {exporting ? <LoaderCircle size={14} className="animate-spin"/> : <Download size={14}/>}
                {role === "student" ? "Download my Excel report" : "Download Excel report"}
              </button>
              <button type="button" onClick={() => void emailWorkbook()} disabled={!role || busy || exporting || emailing || !emailConfigured || !emailVerified} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{emailing ? <LoaderCircle size={14} className="animate-spin"/> : <Send size={14}/>}Email report to me</button>
            </div>
            {!emailConfigured && <p className="mb-2 text-[10px] text-slate-400">Email requires the college sender configuration. Your Excel download is ready to use.</p>}
            {emailConfigured && !emailVerified && <p className="mb-2 text-[10px] text-amber-700">Confirm your sign-in email to use report delivery.</p>}
            {emailConfigured && emailVerified && emailAddress && <p className="mb-2 text-[10px] text-slate-400">Sends only to your verified address: {emailAddress}</p>}
            <form onSubmit={submit} className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={2}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Ask about your interview data…"
                aria-label="Message INTERVIEWIQ Copilot"
                maxLength={4000}
                disabled={!role || busy}
                className="min-h-[48px] max-h-28 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50"
              />
              <button type="submit" disabled={!role || busy || !draft.trim()} aria-label="Send message" className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"><Send size={17}/></button>
            </form>
            <p className="mt-2 text-[10px] text-slate-400">AI-generated explanations can be imperfect. Verify important results in the source reports. Score insights are for practice, not hiring decisions.</p>
          </div>
        </section>
      )}

      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Close INTERVIEWIQ Copilot" : "Open INTERVIEWIQ Copilot"} className="ml-auto flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-3.5 text-sm font-bold text-white shadow-xl transition hover:bg-indigo-700">
        {open ? <X size={18}/> : <MessageCircle size={19}/>}
        {open ? "Close Copilot" : "Ask INTERVIEWIQ"}
      </button>
    </div>
  );
}
