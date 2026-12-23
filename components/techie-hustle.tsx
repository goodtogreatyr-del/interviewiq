"use client";

import { useRef, useState } from "react";
import { Send, Wrench } from "lucide-react";

type Turn = { role: "you" | "techie"; text: string };

const STARTERS = [
  "Interview start nahi ho raha, kya karun?",
  "Uptime alert kaise lagayein?",
  "Ek student ki interview limit khatam ho gayi",
  "TURN server kab chahiye aur kaise lagta hai?",
];

// Techie Hustle answers from the live system state plus the fix-it guides, so the team gets the right
// steps without remembering anything or waiting for a developer.
export default function TechieHustle() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setQuestion("");
    setTurns((t) => [...t, { role: "you", text: q }]);
    setBusy(true);
    try {
      const res = await fetch("/api/support/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: turns.slice(-6) }),
      });
      const data = await res.json();
      setTurns((t) => [...t, { role: "techie", text: data.answer ?? data.error ?? "I could not answer that just now." }]);
    } catch {
      setTurns((t) => [...t, { role: "techie", text: "I could not reach the server. Check your internet and try again." }]);
    }
    setBusy(false);
    setTimeout(() => boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: "smooth" }), 50);
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white"><Wrench size={17} /></span>
        <div>
          <h3 className="font-bold text-slate-900">Techie Hustle</h3>
          <p className="text-xs text-slate-500">Your tech helper. It can see the live system status and knows every fix.</p>
        </div>
      </div>

      <div ref={boxRef} className="mt-4 max-h-80 space-y-3 overflow-auto">
        {turns.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
            Ask anything about the system in plain words, English or Hinglish. Techie Hustle checks what is actually happening right now before answering.
          </div>
        ) : turns.map((t, i) => (
          <div key={i} className={t.role === "you" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${t.role === "you" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-800"}`}>{t.text}</div>
          </div>
        ))}
        {busy && <div className="flex justify-start"><div className="rounded-2xl bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500">Checking the system…</div></div>}
      </div>

      {turns.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {STARTERS.map((s) => <button key={s} onClick={() => void ask(s)} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-700">{s}</button>)}
        </div>
      )}

      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(question); }}>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} placeholder="Type your problem…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
        <button disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Send size={14} /> Ask</button>
      </form>
    </section>
  );
}
