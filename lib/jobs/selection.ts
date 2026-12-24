"use client";

import { useSyncExternalStore } from "react";
import { MAX_SELECTED } from "./board";

// Jobs ticked by the student. Kept for this browser tab, so ticks survive a new search or the next page.
export type Picked = { id: string; title: string; portal: string };
const KEY = "jobs-selected";
const EMPTY: Picked[] = [];
let memory: Picked[] | null = null;
const listeners = new Set<() => void>();

function read(): Picked[] {
  if (memory) return memory;
  try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); memory = Array.isArray(v) ? v : []; } catch { memory = []; }
  return memory!;
}
export function setPicked(next: Picked[]) {
  memory = next.slice(0, MAX_SELECTED);
  try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* private window: the ticks last until reload */ }
  listeners.forEach((l) => l());
}
export function usePicked(): Picked[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => EMPTY);
}
export const applyHref = (list: Picked[]) => `/jobs/apply?ids=${[...list].sort((a, b) => a.portal.localeCompare(b.portal)).map((p) => p.id).join(",")}`;
