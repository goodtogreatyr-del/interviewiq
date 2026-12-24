import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import { RECORDING_DAYS } from "@/lib/interviews/modes";

const STEPS = [
  ["Choose and check", "Pick a voice or video interview, then pass the camera and microphone check."],
  [`Answer at least ${MIN_ANSWERS} questions`, `With fewer than ${MIN_ANSWERS} answers there is no score or analysis. Five or more give a better report.`],
  ["End, then generate", "Press End interview, then the Generate assessment button. For a video interview, keep the page open until it says the video is saved."],
  ["Read your report", `Open “My reports” at the top to see your strengths, compare interviews side by side and watch your videos. Videos are deleted after ${RECORDING_DAYS} days; the analysis stays.`],
];

// Told before the interview, because an interview that ends too early still uses up one attempt.
export default function HowItWorks() {
  return (
    <section className="mt-6 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-6">
      <h2 className="font-bold text-slate-900">Before you start</h2>
      <ol className="mt-4 grid gap-4 sm:grid-cols-2">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>
            <span className="text-sm leading-6 text-slate-600"><b className="block text-slate-900">{title}</b>{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
