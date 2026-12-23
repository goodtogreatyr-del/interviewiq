// Voice interviews run browser-to-OpenAI over WebRTC. On a college network the browser usually sits behind
// NAT, so without a STUN server it cannot work out its own public address and the call never connects.
// Public STUN fixes the common case. Where the network blocks UDP outright (some campus firewalls), only a
// TURN relay works: set the three NEXT_PUBLIC_TURN_* values and it is used automatically.

const STUN_URLS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
  "stun:global.stun.twilio.com:3478",
];

export function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: STUN_URLS }];
  const turnUrls = (process.env.NEXT_PUBLIC_TURN_URLS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
  const username = process.env.NEXT_PUBLIC_TURN_USERNAME;
  const credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
  if (turnUrls.length && username && credential) servers.push({ urls: turnUrls, username, credential });
  return servers;
}

export function createInterviewPeer(): RTCPeerConnection {
  return new RTCPeerConnection({ iceServers: iceServers(), iceCandidatePoolSize: 4, bundlePolicy: "max-bundle" });
}

// Gather candidates before sending the offer, with a short cap so a slow network does not stall the start.
export async function waitForIceGathering(peer: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (peer.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const done = () => { peer.removeEventListener("icegatheringstatechange", check); clearTimeout(timer); resolve(); };
    const check = () => { if (peer.iceGatheringState === "complete") done(); };
    const timer = setTimeout(done, timeoutMs);
    peer.addEventListener("icegatheringstatechange", check);
  });
}

export const CONNECTION_HELP =
  "The voice connection could not be established. This is usually the college network blocking the call. Try mobile data or another Wi-Fi, and tell your placement team if it keeps happening.";
