import type { IceServer } from './protocol';

/** Made in Cloudflare's dashboard; on this computer they are read from .dev.vars. Without them the game works, but never through a relay. */
export type RelayKeys = { TURN_KEY_ID?: string; TURN_KEY_TOKEN?: string };

/** Long enough for an evening: the relay stops passing on a game when its credentials run out. */
const CREDENTIALS_LAST_S = 4 * 60 * 60;
const PATIENCE_MS = 5000;
/** Tells a browser its own public address, so that the other one can reach it. */
const STUN_ONLY: IceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478'] }];

/** The servers that help two browsers to find each other. A relay is among them if there are keys and it answers. */
export async function iceServers(
  { TURN_KEY_ID: id, TURN_KEY_TOKEN: token }: RelayKeys,
  ask: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
): Promise<IceServer[]> {
  if (!id || !token) return STUN_ONLY;
  try {
    const answer = await ask(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: CREDENTIALS_LAST_S }),
        signal: AbortSignal.timeout(PATIENCE_MS),
      },
    );
    if (!answer.ok) return STUN_ONLY;
    const { iceServers } = (await answer.json()) as { iceServers: IceServer[] };
    return Array.isArray(iceServers) ? iceServers : STUN_ONLY;
  } catch {
    return STUN_ONLY;
  }
}
