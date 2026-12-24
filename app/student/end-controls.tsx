"use client";

import { useState } from "react";
import { PhoneOff } from "lucide-react";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";

// Shows how many answers are recorded, and warns before an interview is ended too early for a report.
export default function EndControls({ answers, onEnd }: { answers: number; onEnd: () => void }) {
  const [asking, setAsking] = useState(false);
  const missing = Math.max(0, MIN_ANSWERS - answers);
  return (
    <>
      <button onClick={() => (missing ? setAsking(true) : onEnd())} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white"><PhoneOff size={17} /> End interview</button>
      <span className={`inline-flex items-center rounded-xl px-3 py-2 text-xs font-semibold ${missing ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
        {missing ? `Answers: ${answers} of ${MIN_ANSWERS} needed for a report` : `${answers} answers recorded. Enough for a report; more answers give a better one.`}
      </span>
      {asking && missing > 0 && (
        <div role="alertdialog" aria-label="End the interview early" className="w-full rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          <p><b>Too early for a report.</b> Answer {missing} more {missing === 1 ? "question" : "questions"} first. If you end now you get no score and no analysis, and this still uses one of your interviews.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => setAsking(false)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Continue interview</button>
            <button onClick={onEnd} className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-900">End anyway</button>
          </div>
        </div>
      )}
    </>
  );
}

export function TooShort({ answers }: { answers: number }) {
  return <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">Only {answers} {answers === 1 ? "answer was" : "answers were"} recorded and a report needs {MIN_ANSWERS}, so there is no score or analysis for this interview. Start another one and answer at least {MIN_ANSWERS} questions.</p>;
}
