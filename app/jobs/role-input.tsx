"use client";

import { useId, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { POPULAR_ROLES, ROLE_POOL, suggestRoles } from "@/lib/jobs/roles";

// The role box with suggestions: well-known roles, and roles other students searched. Any other text is fine too.
export default function RoleInput({ value, searched, className, labelledBy = "role-label", autoFocus, onValue }: { value: string; searched: string[]; className: string; labelledBy?: string; autoFocus?: boolean; onValue?: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const ready = useMemo(() => new Set(searched.map((s) => s.toLowerCase())), [searched]);
  const list = useMemo(() => (text.trim() ? suggestRoles(text, [...ROLE_POOL, ...searched]) : POPULAR_ROLES), [text, searched]);
  const shown = open && list.length > 0 && !(list.length === 1 && list[0].toLowerCase() === text.trim().toLowerCase());
  const choose = (r: string) => { setText(r); onValue?.(r); setOpen(false); setAt(-1); };

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <input name="q" id={id} role="combobox" aria-labelledby={labelledBy} autoFocus={autoFocus} aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
        value={text} maxLength={60} autoComplete="off" placeholder="For example: Marketing executive" className={className}
        onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); onValue?.(e.target.value); setOpen(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setAt((i) => (i + (e.key === "ArrowDown" ? 1 : i < 0 ? 0 : -1) + list.length) % list.length); }
          else if (e.key === "Enter" && shown && at >= 0) { e.preventDefault(); choose(list[at]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {shown && (
        <ul id={`${id}-list`} role="listbox" aria-label="Suggested roles" className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {!text.trim() && <li role="presentation" className="px-3 py-1.5 text-xs font-semibold text-slate-500">Popular roles</li>}
          {list.map((r, i) => (
            <li key={r} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r)} onMouseEnter={() => setAt(i)} className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm font-medium text-slate-800 ${i === at ? "bg-indigo-50" : ""}`}>
              <Search size={14} className="shrink-0 text-slate-400" />{r}{ready.has(r.toLowerCase()) && <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><Check size={13} /> Jobs saved</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
