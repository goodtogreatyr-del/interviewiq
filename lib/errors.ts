import type { SupabaseClient } from "@supabase/supabase-js";

// Failures used to vanish into the server console, where nobody looked. Everything important is written to
// app_errors as well, so the placement team can see it on /workspace/health without server access.
export async function logAppError(
  supabase: SupabaseClient,
  area: string,
  error: unknown,
  detail?: string,
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  try {
    console.error(`[${area}]`, message, detail ?? "");
    await supabase.rpc("log_app_error", {
      p_source: "server",
      p_area: area,
      p_message: message,
      p_detail: detail ?? (error instanceof Error ? error.stack?.slice(0, 2000) ?? null : null),
    });
  } catch {
    // Logging must never break the request it is reporting on.
  }
}
