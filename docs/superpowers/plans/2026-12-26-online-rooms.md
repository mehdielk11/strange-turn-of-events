# Online Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people on different computers open one link, choose heroes and play the chained game together, with every connection problem handled in plain words.

**Architecture:** A small Cloudflare Worker serves the page and runs one Durable Object per room, which only introduces the two browsers to each other. The browsers then talk directly over WebRTC through a new `RtcLink`, which plugs into the existing rollback `Session` in place of the grey room's `BroadcastChannel`.

**Tech Stack:** Existing stack, plus wrangler 4.177.0 and `@cloudflare/workers-types` 5.20261223.1 (development only). Playwright 1.66.1 with installed Chrome.

**Spec:** `docs/superpowers/specs/2026-12-25-strange-turn-of-events-design.md`, section 7 and the privacy part of section 9. This plan is milestone 2 of section 11.

**Depends on:** `docs/superpowers/plans/2026-12-26-grey-room.md`, complete. `Link`, `Message`, `Session` and `Scene` keep the interfaces that plan produced.

## Global Constraints

- Everything runs on this computer with `wrangler dev`, no account needed. Publishing is a documented step for the user, never done by an agent.
- Rooms hold exactly two. Links stop working ten minutes after everyone leaves.
- A dropped partner has 60 seconds to rejoin with the same link.
- The server never sees gameplay. It stores only room codes and connection details, only while the room exists. No accounts, no tracking, no logging of addresses.
- No secret is ever committed or sent to the browser. Relay credentials are short-lived and made by the server from `TURN_KEY_ID` and `TURN_KEY_TOKEN`; without them the game still works, without a relay.
- All words on screen are plain English and live in `src/ui/words.ts`.
- Dependency versions are exact.
- The grey room page keeps working at `/grey.html`.

## Review Focus

1. **Both players press Join at the same moment, or the first player refreshes while the second is joining:** one room, two seats, no ghost occupying a seat. (Task 1)
2. **The link is opened inside a chat app's preview, which loads the page but never plays:** a seat is taken only when the visitor presses Join. (Task 1, 3)
3. **A laptop sleeps for a minute:** the partner sees a pause, and rejoining works without a new link. (Task 3)
4. **Copying the link is refused by the browser:** the link is shown as text that can be selected. (Task 3)
5. **A made-up or damaged room code:** a clear message, never a blank page. (Task 1, 3)

## Files

| File | Responsibility |
|---|---|
| `server/room.ts` | Durable Object: seats, relaying introductions, expiry |
| `server/index.ts` | Routes: page files, room socket, relay credentials |
| `server/protocol.ts` | Messages between browser and server (shared) |
| `wrangler.jsonc` | Local and future hosting settings |
| `src/net/rtcLink.ts` | A `Link` over WebRTC |
| `src/net/roomClient.ts` | Talks to the room server, builds the `RtcLink`, rejoins |
| `src/ui/words.ts`, `src/ui/lobby.ts`, `src/ui/overlay.ts` | Words, lobby, pause and problem messages |
| `src/app/game.ts` | Runs a session and scene from a given `Link` |

---

### Task 1: The room server

**Files:** Create `server/{protocol,room,index}.ts`, `wrangler.jsonc`; Test `tests/server/room.test.ts`

**Interfaces, produces:**

```ts
// protocol.ts
export const PROTOCOL = 1;
export type ToServer =
  | { t: 'join'; version: string; token?: string }     // token returned earlier, to reclaim a seat
  | { t: 'hero'; hero: 0 | 1 } | { t: 'ready'; ready: boolean }
  | { t: 'signal'; data: unknown };
export type ToClient =
  | { t: 'joined'; seat: 0 | 1; token: string }
  | { t: 'room'; seats: [Seat, Seat]; started: boolean }
  | { t: 'signal'; data: unknown }
  | { t: 'refused'; why: 'full' | 'gone' | 'version' };
export type Seat = { taken: boolean; online: boolean; hero: 0 | 1 | null; ready: boolean };
```

Routes: `POST /api/rooms` returns `{ code }`; `GET /api/rooms/:code/socket` upgrades to a WebSocket; `GET /api/relay` returns `{ iceServers }`.

**Rules**

- Codes: 6 characters from `BCDFGHJKLMNPQRSTVWXZ23456789`, from the platform's secure random source.
- A socket holds no seat until it sends `join`. A seat's token is 128 random bits; only its holder can reclaim it. A new socket with a valid token replaces the old one.
- An offline seat stays reserved for 60 seconds, then frees up.
- Hero choice: first to pick gets it; picking a taken hero changes nothing. `started` becomes true when both are online, have different heroes and are ready, and stays true for rejoins.
- Signals go only to the other seat. Messages over 64 KB, malformed messages, or more than 100 a second close that socket.
- The room is erased ten minutes after the last player leaves, using a Durable Object alarm.
- `version` must match the other seat's, otherwise `refused: version`.
- Socket upgrades are accepted only from the page's own origin.

- [ ] **Step 1: Write the failing tests.** Keep the seat rules in a pure class inside `room.ts`, tested with a fake clock; test the routes through wrangler's local test server.

```ts
test('two players get seats 0 and 1; a third is refused as full');
test('opening the socket without joining takes no seat');
test('a token reclaims its seat and replaces the old socket');
test('a wrong token cannot take a reserved seat');
test('a seat is kept for 60 s, then freed');
test('hero already taken: choice unchanged');
test('starts only when both are online, ready and different');
test('signals reach only the partner');
test('unknown code is refused as gone; the room is erased 10 minutes after the last leaves');
test('different versions are refused');
test('oversized, malformed and flooding messages close the socket');
test('another website cannot open the socket');
```

- [ ] **Step 2:** Run `npm test -- server`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: room server`.

### Task 2: Direct connection between browsers

**Files:** Create `src/net/rtcLink.ts`, `src/net/roomClient.ts`; Test `tests/net/wire.test.ts`, `e2e/rtc.spec.ts`

**Interfaces, produces:**

```ts
// rtcLink.ts
export function encode(m: Message): Uint8Array;
export function decode(data: ArrayBuffer): Message | null;     // null for anything malformed
export class RtcLink implements Link { readonly state: 'connecting' | 'open' | 'lost'; readonly relayed: boolean }
// roomClient.ts
export class RoomClient {
  static create(): Promise<string>;                             // room code
  constructor(code: string, opts: { hideAddress: boolean });
  join(): void; chooseHero(hero: 0 | 1): void; setReady(ready: boolean): void; leave(): void;
  onChange(cb: (s: RoomState) => void): void;
}
export type RoomState = { phase: 'joining' | 'lobby' | 'connecting' | 'open' | 'lost' | 'refused' | 'failed';
  why?: 'full' | 'gone' | 'version'; seat?: 0 | 1; seats?: [Seat, Seat]; started: boolean; link?: RtcLink };
```

**Rules**

- Two data channels: `inputs` and `print` messages on an unordered one without resending; `hello` and `state` on a reliable ordered one.
- `inputs` messages are at most 40 bytes. Received data is checked before use; lengths and ticks out of range are dropped.
- Relay use: `iceTransportPolicy: 'relay'` when `hideAddress` is on; otherwise the browser chooses.
- If the direct connection drops, try an ICE restart through the room server; `lost` after 5 seconds without data. The room socket reconnects by itself, waiting 0.5, 1, 2, then 4 seconds between tries.
- `failed` after 20 seconds without a first connection.

- [ ] **Step 1: Write the failing tests**

```ts
test('every message survives encode and decode');            // including a full world state
test('truncated, oversized and random bytes decode to null'); // 10,000 seeded random inputs
test('an inputs message is at most 40 bytes');
// e2e, two Chrome pages through wrangler dev:
test('two pages connect and play 600 matching ticks');
test('losing and regaining the network reconnects and the worlds still match');
```

- [ ] **Step 2:** Run `npm test -- wire`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck` and `npx playwright test rtc`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: direct connection between players`.

### Task 3: From link to playing

**Files:** Create `src/ui/{words,lobby,overlay}.ts`, `src/app/game.ts`, `grey.html`; Modify `index.html`, `src/app/main.ts`, `src/net/session.ts` (a `paused` status shared by both sides), `vite.config.ts`; Test `tests/net/pause.test.ts`, `e2e/lobby.spec.ts`

**Rules**

- `/` shows the title, **Play together**, and Settings with **Hide my address**. Creating a room moves to `/r/CODE`, shows the link with a **Copy link** button, and "Waiting for your friend".
- Opening `/r/CODE` shows **Join**. No seat is taken before it is pressed.
- The lobby shows both heroes with their skill in one line, who has chosen which, and **Ready**.
- The seat token is kept in `sessionStorage`, so a refresh in the same tab rejoins by itself.
- If either tab is hidden, both see "Paused: your friend switched tab" (or "you") and continue after a 3-2-1 when both are back.
- Partner lost: "Lost your friend. Waiting for them to come back" with a 60 second countdown, then **Back to start**.
- Slow connection icon when ping is over 200 ms or the session stalls for more than a second.
- Messages: room full, link expired, please refresh (version), could not connect with **Try again**.
- An error while handling a message from the other computer stops the game with the same plain message as an error in a frame. It never freezes the picture or shows only in the console.
- Every control works by keyboard, has a visible focus ring and an accessible name. Text contrast is at least 4.5 to 1.
- A rejoin restarts at the last saved point the game offers; until chapters exist, that is the start.

- [ ] **Step 1: Write the failing checks**

```ts
test('pausing on one side pauses both; resuming keeps the worlds matching');
// e2e:
test('create, copy link, join, choose heroes, ready, play: under 60 s and by keyboard alone');
test('a third visitor is told the room is full');
test('an unknown code shows a message and a way back');
test('hiding a tab pauses both; returning counts down and continues');
test('closing a tab shows the countdown; reopening the link in that tab continues');
test('when copying is refused, the link can still be selected');
test('the grey room still works at /grey.html');
```

- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`, `npm run build`, then `npx playwright test`. Expected: PASS.
- [ ] **Step 5:** Update `README.md`: running online play locally, playing across two computers on one home network, and a "Putting it on the internet" section the user follows themselves (create the Cloudflare account, `wrangler login`, relay key, `wrangler deploy`).
- [ ] **Step 6:** Commit `feat: play together by link`.

## Not covered on this computer

A real relay, real internet routes and Apple silicon. The README lists them as checks to do after publishing.
