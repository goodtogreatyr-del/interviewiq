"use client";

import { useSyncExternalStore } from "react";
import { MAX_SELECTED } from "./board";

// Jobs ticked by the student. They belong to one search ("scope"): another role, city or filter starts with nothing ticked,
// so jobs of an old search can never travel into a new application. Going to the next page keeps them.
export type Picked = { id: string; title: string; portal: string };
type Stored = { scope: string; jobs: Picked[] };
const KEY = "jobs-selected";
const NONE: Stored = { scope: "", jobs: [] };
const EMPTY: Picked[] = [];
let memory: Stored | null = null;
const listeners = new Set<() => void>();

function read(): Stored {
  if (memory) return memory;
  try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); memory = v && typeof v.scope === "string" && Array.isArray(v.jobs) ? (v as Stored) : NONE; } catch { memory = NONE; }
  return memory!;
}
export function setPicked(scope: string, jobs: Picked[]) {
  memory = { scope, jobs: jobs.slice(0, MAX_SELECTED) };
  try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* private window: the ticks last until reload */ }
  listeners.forEach((l) => l());
}
export const clearPicked = () => setPicked("", []);
export function usePicked(scope: string): Picked[] {
  const stored = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => NONE);
  return stored.scope === scope ? stored.jobs : EMPTY;
}
