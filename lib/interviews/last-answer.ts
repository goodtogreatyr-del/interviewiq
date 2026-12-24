// A report needs at least this many answers. The assess routes use the same number.
export const MIN_ANSWERS = 3;

type VoiceEvent = { type?: string; item_id?: string };

// The text of an answer arrives a moment after the student stops speaking. Closing the line the instant they
// press End used to lose the last answer, so we wait for it, for a few seconds at most.
export function createAnswerTracker() {
  const waiting = new Set<string>();
  let speaking = false;
  return {
    onEvent(event: VoiceEvent) {
      if (event.type === "input_audio_buffer.speech_started") speaking = true;
      if (event.type === "input_audio_buffer.speech_stopped") speaking = false;
      if (event.type === "input_audio_buffer.committed" && event.item_id) { speaking = false; waiting.add(event.item_id); }
      if (event.type?.startsWith("conversation.item.input_audio_transcription.") && /completed|failed/.test(event.type) && event.item_id) waiting.delete(event.item_id);
    },
    async settle(channel: RTCDataChannel | null) {
      if (!channel || channel.readyState !== "open") return;
      let committing = speaking;
      if (speaking) channel.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
      const until = Date.now() + 5000;
      while (Date.now() < until && (committing || waiting.size)) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (!speaking) committing = false;
      }
    },
    reset() { waiting.clear(); speaking = false; },
  };
}
