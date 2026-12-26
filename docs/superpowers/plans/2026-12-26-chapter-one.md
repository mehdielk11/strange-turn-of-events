# Chapter One Puzzles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Crooked Steeple can be played from the spell going wrong to the way out, in plain shapes, by two people online.

**Architecture:** The chapter is a list of rooms, each a checked data file. `SimWorld` holds one room at a time and moves to the next when both heroes reach the exit, inside the simulation, so rollback covers it. The Topple turns the room and the heroes by an exact quarter turn while the camera hides the seam by rolling, so "down" is always -y in the code.

**Tech Stack:** As in the earlier plans; nothing new.

**Spec:** `docs/superpowers/specs/2026-12-25-strange-turn-of-events-design.md`, sections 3 to 6. This plan is milestone 3 of section 11.

**Depends on:** `2026-12-26-grey-room.md` and `2026-12-26-online-rooms.md`, both complete.

## Global Constraints

- Every rule in the grey room plan's Global Constraints still applies: fixed steps, allowed arithmetic, no browser code in `src/sim`, numbers in `tuning.ts`, fixed creation order.
- Every puzzle needs both players and the chain. Neither hero can finish a room alone.
- Both players have something to do at the same time; nobody waits more than about 10 seconds.
- A mistake costs at most 30 seconds, and a failed try can be repeated within 10.
- Levels are data only. A damaged level fails when loaded, with the room and the reason.
- Speech bubbles are under ten words and never block play. All words are in `src/ui/words.ts`.
- **A room that teaches a skill can't be finished without it.** In the grey room, pairs could skip the hoist by dropping on opposite sides of the beam, because equal weights hold still. So hoist rooms gate on Heavy with a cracked floor (or a floor only Heavy can press down), never on height alone. Every such room has a seeded search with both heroes acting and that skill never pressed, and nobody reaches the exit. The search must first find the known skip in the grey room, or it proves nothing. Start from `.superpowers/sdd/2026-12-26-grey-room/skip-search.ts`, moved to `tests/sim/search.ts` in Task 2.
- **Corners the chain bends round keep one fixed list per room.** `updateBends` assumes corners never appear, vanish or move, and a bend stores its corner's number. So ghost platforms, cracked floors and the clapper are in the list from the start, each corner with an `active` flag that is part of the saved state. When a floor breaks, bends on its corners are released in the same step. A ghost turns solid only when neither a hero nor the chain is inside it. The chain slides over the clapper as if it stood still, using its rest position. `quarterTurn` keeps the corner order, so bends stay valid.
- Climbing is allowed when the chain's total turn is at most `CLIMB_MAX_TURN` (ruling from the grey room: over a ledge yes, over a beam no).

## Review Focus

1. **One hero leaves through the exit while the other is still hanging:** nothing happens until both are there. (Task 1)
2. **A prediction is wrong exactly when the room changes:** both worlds still match after replay. (Task 1)
3. **Wren drops her lantern while both stand on ghost platforms:** both fall fairly; nobody is stuck inside when it turns solid again. (Task 2)
4. **A room left half-solved with a broken floor and both heroes below it:** there is a way back or it resets by itself. (Tasks 2 to 4)
5. **One player presses everything at once, for minutes:** no crash, no way out of the room. (Task 5)

## Files

| File | Responsibility |
|---|---|
| `src/sim/room.ts` | Room type, contact geometry, quarter turn |
| `src/sim/levels/check.ts` | Checks a level when loaded |
| `src/sim/levels/*.ts` | One data file per room; `index.ts` lists them in order |
| `src/sim/props.ts` | Ghost platforms, cracked floors, bell |
| `src/sim/hero.ts`, `src/sim/world.ts` | Grab, Glow, room changes, saving points |
| `src/render/{scene,camera,chainView,motion}.ts`, `src/app/{win,warmUp}.ts` | Each takes one room for life today; Task 1 gives them a change of room |
| `src/app/signals.ts`, `src/ui/bubbles.ts` | Point, count, emotes, speech |
| `src/input/gamepad.ts` | Gamepad to buttons |
| `tests/sim/rooms/*.test.ts` | One file per room, so they run at the same time |

---

### Task 1: Rooms one after another

**Files:** Create `src/sim/levels/{check,index}.ts`; Modify `src/sim/{room,world,tuning}.ts`, `src/net/session.ts`, `src/app/game.ts`, `src/render/{scene,camera,chainView,motion}.ts`; Test `tests/sim/chapter.test.ts`, `tests/sim/levels.test.ts`

**Interfaces, produces:**

```ts
// room.ts: Room gains
export type Room = { name: string; boxes: Box[]; spawns: [Vec, Vec]; exit: Box; fallY: number;
  ghosts: Box[]; cracked: Box[]; bell?: Bell; bubbles: Bubble[]; hint: Vec };
export type Bell = { at: Vec; clapper: Box; swings: number };
export type Bubble = { who: 0 | 1; words: string; when: 'start' | { inside: Box } };   // words = key in words.ts
export function quarterTurn(room: Room): Room;              // exact: swaps and negates, no trigonometry
// levels/check.ts
export function checkRoom(room: Room): string[];            // problems in plain words; empty when fine
// world.ts
new SimWorld(rooms: Room[], start?: number);                // replaces new SimWorld(room)
WorldView gains: room: number; finished: boolean; since: number   // steps in this room
```

**Rules**

- When both heroes stand in the exit for 30 ticks, load the next room: heroes at its spawns, bends empty, timers reset. After the last room, `finished` stays true.
- `save`/`restore` work across a room change in both directions.
- Each room's start is its saving point. The browser remembers the furthest room for the pair; a rejoining pair starts at the lower of their two saved rooms, sent in `hello`.
- `hello` goes over the reliable channel and `inputs` over the fast one, so inputs can arrive first. Tick 0 therefore waits for the partner's `hello`, and a run starts from the world of the agreed room.
- A saved world names its room; `restore` picks that room before it checks the rest against it (`isState`).
- `finished` is part of the shared world, so both see the end at the same step. `greyRoom` is no longer named in `onlineGame.ts`, `testHook.ts` and `warmUp.ts`.
- `checkRoom` finds: spawns inside boxes or more than a chain apart, unreachable exit (outside the room), boxes with no size, missing words, `fallY` above the lowest floor.
- The grey room keeps working as a one-room chapter.
- Fix in this task: a hero holding Brace beside a step 18 to 25 cm higher than the floor can hang in the air for up to half a second (`settleSpeed` stops on a corner that `feetTouch` ignores, `room.ts`). Test it with a 20 cm step.

- [ ] **Step 1: Write the failing tests**

```ts
test('both in the exit for 30 ticks moves on; one alone does not');
test('restore works from either side of a room change');
test('two sessions with 75 ms and 5% loss cross three room changes and still match');
test('a pair with different saved rooms starts at the lower one');
test('inputs that arrive before the first hello do not start the game in the wrong room');
test('four quarter turns give back exactly the same room');
test('each kind of damaged level is reported by name');
```

- [ ] **Step 2:** Run them. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: chapters made of rooms`.

### Task 2: Grab, Glow, ghost platforms, cracked floors and the bell

**Files:** Create `src/sim/props.ts`; Modify `src/sim/{buttons,hero,world,tuning}.ts`, `src/input/keyboard.ts`, `src/render/scene.ts`; Test `tests/sim/{grab,glow,cracked,bell}.test.ts`

**Interfaces, produces:** `Btn.Grab = 128`; `HeroView` gains `grabbing: boolean; grip: number; glowing: boolean`; `WorldView` gains `ghosts: boolean[]; cracked: number[]; bell: { angle: number; rung: number } | null`.

**Rules**

- **Grab** (Shift, right trigger): hold a wall or ledge for 3 seconds, then slip; refills on the ground. A grabbing hero holds the chain like a braced one, but only while grip lasts. Jumping lets go and hops off. Not while Heavy or Glowing.
- **Glow** (Wren's skill): ghost platforms within 4 m of her are solid for both. Glowing hands can't grab or tug. A platform turns solid only when no hero is inside it. It goes soft at once when out of range.
- **Cracked floor:** breaks when Heavy Bodkin lands on it or stands on it for 0.5 seconds. It returns when the heroes are sent back to a safe place or the room is reset.
- **Bell:** the chain can hang over its clapper. Pushing together, both the same way in rhythm, builds the swing; one alone cannot ring it. `swings` good swings ring it.
- **Both holding Reset** restarts the room.

- [ ] **Step 1: Write the failing tests**

```ts
test('grab holds 3.0 s, slips, and refills only on the ground');
test('a grabbing hero holds a hanging partner until the grip ends');
test('ghosts are solid within 4 m of a glowing Wren, soft beyond, for both heroes');
test('a ghost never turns solid around a hero');
test('glowing stops grab and tug');
test('Heavy breaks a cracked floor; an ordinary jump does not');
test('a broken floor is back after returning to safety');
test('a chain bent round a floor that breaks falls free, and never passes through a solid box');
test('a ghost stays soft while the chain hangs through it');
test('two heroes pushing in rhythm ring the bell; one alone never does in 60 s');
test('save and restore in the middle of each of these matches an unrestored world');
```

- [ ] **Step 2:** Run them. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: grab, glow, cracked floors and the bell`.

First split `setVelocities` in `world.ts` (tug, climb, lift) in a commit of its own, before anything is added to it.

### Task 3: The Snap, First Steps, Rotten Floors, Ghost Stairs

**Files:** Create `src/sim/levels/{snap,firstSteps,rottenFloors,ghostStairs}.ts` and one test file each in `tests/sim/rooms/`

| Room | What it must make them do |
|---|---|
| **The Snap** | No chain at first. Wren walks to her cauldron as Bodkin passes; the chain snaps on. Under 30 seconds, can't be failed. `Room` gains `chainFrom?: Box`: the chain exists once both are inside |
| **First Steps** | One braces, the other swings across; then the reverse. Tug to climb up |
| **Rotten Floors** | Bodkin breaks a floor and falls; Wren, braced above, catches him and he swings to a side ledge. Twice, the second time with less warning |
| **Ghost Stairs** | Wren lights steps under Bodkin while he anchors her over the gaps between; they take turns to lead |

**Every room's test file has the same five checks**

```ts
test('a recorded solution finishes the room');
test('the same solution started 10 ticks later still finishes, or can be retried within 10 s');
test('neither hero finishes alone');           // the other idle: 500 seeded searches of 1,800 ticks
test('no dead ends');                          // from 200 random states, falling or resetting leads back to a safe place
test('chain at most 5.10 m and nobody inside a box');
// Ghost Stairs without Glow; Rotten Floors, The Bell Lift and The Last Beam without Heavy; The Last Beam also without Glow:
test('cannot be finished without the skill it teaches');
```

- [ ] **Step 1:** Write the tests for each room first. Run. Expected: FAIL.
- [ ] **Step 2:** Build the rooms until they pass. Change rooms, never the checks.
- [ ] **Step 3:** Run `npm test`. Expected: PASS. Commit `feat: first four rooms`.

### Task 4: The Bell Lift, The Great Bell, The Topple

**Files:** Create `src/sim/levels/{bellLift,greatBell,topple}.ts`; Modify `src/sim/world.ts`, `src/render/scene.ts`; Test one file each in `tests/sim/rooms/`

| Room | What it must make them do |
|---|---|
| **The Bell Lift** | The chain goes over a beam; Heavy lifts Wren; she lights a ghost ledge and swings onto it, braces, and he follows. Two lifts, the second higher |
| **The Great Bell** | Both hang from the clapper and pump together until it rings five times |
| **The Topple** | The ring shakes the tower for 2 seconds, then the room is `quarterTurn(greatBell)` with both heroes turned the same way. They tumble to the new floor and walk out. About 15 seconds, can't be failed |

- `WorldView` gains `turned: number`, steps since the quarter turn. The scene rolls the camera from 90 degrees to level over 1.5 seconds, so nothing appears to jump.
- A turned hero who would touch a box is moved to the nearest free spot, by a fixed search order.
- With reduced camera motion on, the roll becomes a fade.

- [ ] **Step 1:** Write the five standard checks per room, plus `test('positions, bends and speeds turn exactly')` and `test('the turn survives rollback')`. Run. Expected: FAIL.
- [ ] **Step 2:** Build. **Step 3:** Run `npm test`. Expected: PASS. Commit `feat: bell rooms and the topple`.

### Task 5: The Sideways Stair, The Last Beam, and a complete chapter

**Files:** Create `src/sim/levels/{sidewaysStair,lastBeam}.ts`; Test one file each, plus `tests/sim/wholeChapter.test.ts`

| Room | What it must make them do |
|---|---|
| **The Sideways Stair** | Familiar swings, but windows are pits and chandeliers are bridges |
| **The Last Beam** | Two beams, one shaft. Each hoist sets up the next, and brace, swing, climb, Glow and Heavy are all needed. Ends outside, with a small green leaf on the chain |

- [ ] **Step 1:** Write the five standard checks per room, plus:

```ts
test('the whole chapter, played from one recording, finishes');
test('the same over 100 ms ping and 2% loss: both worlds match at every room change');
test('ten minutes of random buttons from both players: no crash, nobody outside the room');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Build. **Step 4:** Run `npm test`. Expected: PASS. Commit `feat: chapter one complete`.

### Task 6: Talking without a microphone, help, and gamepads

**Files:** Create `src/app/signals.ts`, `src/ui/bubbles.ts`, `src/input/gamepad.ts`; Modify `src/net/link.ts` (`{ t: 'signal'; run; kind; at? }`, reliable), `src/render/scene.ts`, `src/ui/words.ts`; Test `tests/app/signals.test.ts`, `tests/input/gamepad.test.ts`, `e2e/signals.spec.ts`

**Rules**

- **Point** (Q, Y): a marker at the hero, or at the mouse if it moved in the last second; both see it for 3 seconds.
- **Count** (R, D-pad up): "3, 2, 1, GO!" for both, on the same simulation ticks despite lag.
- **Emotes** (1 to 4): cheer, sorry, laugh, panic, over the hero for 2 seconds.
- Signals never change the simulation. At most 3 a second are sent.
- **Help:** after four falls or resets in a room, a ghost-crow points at the room's `hint`.
- **Grab also on C** in the online game, besides Shift: pressing Shift five times opens the Sticky Keys question of Windows. The key line shows both.
- **Gamepad:** as in the design's table. Works alongside the keyboard; unplugging releases its buttons.
- **Controls card:** the keys are shown in the lobby and by holding Tab.

**First, in a commit of its own, five leftovers from the online milestone, each with a test seen failing:**

1. When the card over the game changes, the focus must not move from **Play again** to **Back to start**: the next Space would leave the room (`src/ui/overlay.ts`). Focus the picture unless the same button is still there.
2. "Hasn't come back yet" is lost when the waiting player reloads the lobby, and a sleeping friend is shown as present for up to 150 s (`src/app/visit.ts`, `src/ui/lobby.ts`). Use `state.heard` also outside `parting === 'lost'`. Reloading during the minute of waiting must not end in "Could not connect" again and again either.
3. An open "are you there" question must follow the seat to its new socket (`server/room.ts`, `settle`).
4. The 2.5 s rule for a silent friend applies only while `started` is true (`src/net/roomClient.ts`, `isDoubted`).
5. A picture that can't start (graphics turned off) must not be reported as "server can't be reached" (`src/app/loadGame.ts`, `src/app/visit.ts`), but say what is wrong in plain words.

- [ ] **Step 1: Write the failing tests**

```ts
test('GO appears on the same tick for both at 0, 50 and 150 ms');
test('signals do not change the fingerprint');
test('more than 3 signals a second are dropped');
test('the crow appears after the fourth failure and is gone in the next room');
test('gamepad maps every action; unplugging releases everything; small stick drift is ignored');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run `npm test`, `npm run typecheck` and `npx playwright test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: signals, help and gamepads`.

## Not provable here

Whether the puzzles are fun and clear to people who have never seen them. The recordings prove each room can be finished and not skipped; only playtests with real pairs answer the rest.
