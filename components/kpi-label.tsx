"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { kpiHelp } from "@/lib/kpi-help";

// A skill's name. With the mouse on it (or when it is tapped or focused) a short box says what the skill means;
// it goes away when the mouse leaves. The box is drawn on top of the whole page, so a table row or a scrolling table never hides it.
export default function KpiLabel({ k, label, className = "" }: { k: string; label: string; className?: string }) {
  const text = kpiHelp(k);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  // the box is fixed on the screen, so it closes when the page scrolls
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [at]);
  if (!text) return <span className={className}>{label}</span>;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const up = r.bottom + 110 > window.innerHeight;
    setAt({ x: Math.max(8, Math.min(r.left, window.innerWidth - 272)), y: up ? r.top - 6 : r.bottom + 6, up });
  };
  const hide = () => setAt(null);
  return (
    <span ref={ref} tabIndex={0} aria-describedby={at ? id : undefined} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={() => (at ? hide() : show())}
      className={`inline-flex cursor-help items-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${className}`}>
      <span className="underline decoration-slate-300 decoration-dotted underline-offset-4">{label}</span>
      <Info size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
      {at && createPortal(
        <span role="tooltip" id={id} style={{ position: "fixed", left: at.x, top: at.y, transform: at.up ? "translateY(-100%)" : undefined }}
          className="pointer-events-none z-[60] w-64 rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-normal normal-case leading-5 tracking-normal text-white shadow-lg">{text}</span>,
        document.body
      )}
    </span>
  );
}
