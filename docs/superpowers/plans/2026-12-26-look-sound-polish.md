# Look, Sound and Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chapter One looks like a storybook at night, sounds alive, has proper menus and settings, and is ready for the user to publish.

**Architecture:** All art is drawn by code as vector shapes and all sound is made by code with Web Audio, so everything is original and almost nothing is added to the download. Both only read `WorldView`. A single `events.ts` turns changes between confirmed views into one-time events, so replayed steps never repeat a sound or a puff of dust.

**Tech Stack:** As in the earlier plans; nothing new.

**Spec:** `docs/superpowers/specs/2026-12-25-strange-turn-of-events-design.md`, sections 8, 9 and 10. This plan covers milestones 4 and 5 of section 11, except publishing and playtests with people, which are the user's.

**Depends on:** the grey room, online rooms and chapter one plans, all complete.

## Global Constraints

- `src/render` and `src/audio` never change the world and never call `step`, `save` or `restore`.
- 60 frames per second at 1920 x 1080 on this computer, with at least half of each 16.7 ms frame left over. Drawing costs under 4 ms.
- First load under 3 MB compressed. No images, fonts or sounds from other sites.
- Direction: dark ink-like shapes in front, soft painted layers behind, warm lantern light as the main colour. The chain glows faintly and is the easiest thing to see.
- Wren is small, round and orange. Bodkin is tall, angular and blue. Both keep the same collision shape. They can be told apart in greyscale.
- Ghost platforms have a dotted outline when not solid.
- What can be stood on is always clear: the drawn edge is within 0.05 m of the real one.
- Reduced camera motion turns off shake, roll and zoom changes. It starts on when the computer asks for reduced motion.
- Words are plain English in `src/ui/words.ts`.

## Review Focus

1. **A prediction is wrong about a landing or a bell ring:** the sound plays once or not at all, never twice. (Task 1)
2. **The browser blocks sound until a click:** no error, and sound starts with the first press. (Task 3)
3. **The window is resized, tiny, very wide, or on a high-density screen:** both heroes stay in view. (Task 2)
4. **A key is set to two actions, or a key every action needs is removed:** it is refused with a reason, and Reset to defaults always works. (Task 4)
5. **The computer has no graphics acceleration:** a plain message instead of a black page. (Task 2)

## Files

| File | Responsibility |
|---|---|
| `src/app/events.ts` | One-time events from confirmed world changes |
| `src/render/palette.ts`, `src/render/backdrop.ts` | Colours; painted layers per room |
| `src/render/heroArt.ts` | Wren and Bodkin, animated from their state |
| `src/render/props.ts`, `src/render/particles.ts` | Bell, ghosts, cracked floors, lantern light; dust and sparks |
| `src/audio/{engine,effects,music}.ts` | Volume and unlocking; effects; music |
| `src/ui/{menu,settings}.ts`, `src/app/settings.ts` | Menus; saved settings |

---

### Task 1: Things happen once

**Files:** Create `src/app/events.ts`; Modify `src/net/session.ts` (expose `confirmed: WorldView` and `confirmedTick`); Test `tests/app/events.test.ts`

**Interfaces, produces:**

```ts
export type GameEvent =
  | { t: 'jump' | 'land' | 'brace' | 'tug' | 'grab' | 'slip' | 'heavy' | 'glow' | 'fall' | 'return'; who: 0 | 1; at: Vec; strength: number }
  | { t: 'chainTight' | 'chainSlack'; strength: number }
  | { t: 'crack' | 'ghostSolid' | 'ring'; at: Vec }
  | { t: 'room'; room: number } | { t: 'topple' } | { t: 'finished' };
export class Events { constructor(player: 0 | 1); update(predicted: WorldView, confirmed: WorldView, tick: number): GameEvent[] }
```

- Your own jump, brace, tug, grab and skill come from the predicted world, at once. Everything else comes from the confirmed world.

- [ ] **Step 1: Write the failing tests**

```ts
test('each event is reported once, at 0, 75 and 150 ms with 10% loss');   // compared with a run without lag
test('your own jump is reported within 2 ticks at any lag');
test('a guess that turns out wrong never reports a partner event');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run `npm test` and `npm run typecheck`. Expected: PASS. **Step 5:** Commit `feat: one-time events`.

### Task 2: The storybook look

**Files:** Create `src/render/{palette,backdrop,heroArt,props,particles}.ts`; Modify `src/render/{scene,chainView}.ts`; Test `tests/render/palette.test.ts`, `e2e/look.spec.ts`

- **Room:** ink-dark stone with uneven edges, cracks, moss and lit rims near lanterns; three painted layers behind that move at different speeds; a big moon through broken windows. After the Topple the same decorations lie on their sides.
- **Wren:** round cloak, oversized hat that lags behind her movement, lantern. **Bodkin:** tall helmet with a plume, square shoulders, two pale eyes that show his mood. Both squash on landing, lean into runs, stretch while hanging, dig in while bracing, and blink.
- **Chain:** oval links with a faint warm glow; colder and brighter as it tightens; sparks at bends when sliding fast.
- **Light:** soft pools from lanterns and Wren's Glow, drawn with additive sprites, no per-pixel lighting.
- **Camera:** shows both heroes with room to spare, looks ahead a little in the direction they move, zoom between fixed limits, small shake for the bell and Heavy landings.

- [ ] **Step 1: Write the failing checks**

```ts
test('heroes, chain and floor differ in lightness by at least 25 (CIELAB L) from the backdrop and from each other where they meet');
// e2e, in each room, at 1920x1080, 1280x720 and 2560x1080:
test('both heroes stay in view during the recorded solution');
test('drawing takes under 4 ms on average and frames stay at 60 per second');
test('a browser without WebGL shows a message');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Take a screenshot of every room, look at each one, and fix what is hard to read or ugly. Save the final ones to `docs/screenshots/`. **Step 5:** Run all tests. Expected: PASS. **Step 6:** Commit `feat: storybook look`.

### Task 3: Sound and music

**Files:** Create `src/audio/{engine,effects,music}.ts`; Modify `src/app/game.ts`; Test `tests/audio/music.test.ts`, `e2e/sound.spec.ts`

- **Chain first:** clinks that follow how fast links move while slack, a creak that rises as it tightens, a snap to taut that you feel.
- **Rest:** steps, jumps, landings (Bodkin's in armour), brace, tug, grab and slip, Heavy's thud, Glow's hum, cracking floor, ghost chimes, the great bell, the Topple's rumble, room finished, and short voice-like mumbles for speech bubbles.
- **Music:** made from notes as data: a slow music-box waltz in a minor key. Layers join when the chain is tight, when both hang, and near the exit. The Topple turns the melody upside down.
- At most 24 sounds at once. Volume follows the settings at once. Everything is quiet when paused.

- [ ] **Step 1: Write the failing tests**

```ts
test('every bar has the right length and every note is in the key');
test('inverting the melody twice gives the original');
// e2e, using an offline audio context:
test('every event makes a sound between -40 and -6 dBFS peak, and nothing clips with 24 at once');
test('no sound before the first press, no console errors, sound after it');
test('muting music leaves effects, and the reverse');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run all tests. Expected: PASS. **Step 5:** Commit `feat: sound and music`.

### Task 4: Menus, settings and the ending

**Files:** Create `src/ui/{menu,settings}.ts`, `src/app/settings.ts`; Modify `index.html`, `src/ui/lobby.ts`, `src/input/{keyboard,gamepad}.ts`; Test `tests/app/settings.test.ts`, `e2e/menu.spec.ts`

- **Title:** the name, the tower behind it, two heroes on a swinging chain; **Play together**, **Play on one keyboard**, **Settings**.
- **Play on one keyboard:** both heroes on one computer, no connection. Player one uses WASD and the keys near it, player two the arrows and the keys near them. Both sets are shown before starting.
- **Settings:** music volume, effects volume, reduced camera motion, hide my address, and changing keys for both players. Kept in `localStorage`; damaged saved settings fall back to defaults.
- **Escape** opens a menu: continue, restart room, settings, leave. Online it says that the game is still running for the friend, or pauses both.
- **Ending:** time taken, falls, and who dragged whom most, told as a joke; a leaf growing on the chain; **Play again**.
- Everything works by keyboard and gamepad, has visible focus, and passes contrast of 4.5 to 1.

- [ ] **Step 1: Write the failing checks**

```ts
test('two actions cannot share a key; reset restores defaults; damaged settings are ignored');
// e2e:
test('one keyboard: both heroes move at the same time and can finish First Steps');
test('settings survive a reload and take effect without one');
test('changed keys are used and shown in the controls card');
test('the menus work by keyboard alone');
test('the ending shows after the last room and Play again starts over for both');
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run all tests. Expected: PASS. **Step 5:** Commit `feat: menus, settings and the ending`.

### Task 5: Ready to publish

**Files:** Modify `README.md`, `vite.config.ts`, `wrangler.jsonc`; Create `docs/publishing.md`, `docs/playtest.md`; Test `e2e/release.spec.ts`

- [ ] **Step 1: Write the failing checks**

```ts
test('first load is under 3 MB compressed and playable within 10 s at 20 Mbps with 40 ms delay');
test('nothing is loaded from another site');
test('the whole chapter, two Chrome windows, 100 ms ping and 2% loss: finishes, 0 mismatches, 60 frames per second');
test('twenty minutes of play: memory grows by less than 20 MB after the first two');    // run as 10 rooms restarted, sped up where possible
```

- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Make them pass. **Step 4:** Run everything. Expected: PASS.
- [ ] **Step 5:** Write `docs/publishing.md` (what the user does, step by step, with costs and what is still untested: a real relay, real internet, Apple silicon) and `docs/playtest.md` (how to run a test with a pair, what to watch, five questions).
- [ ] **Step 6:** Commit `chore: ready to publish`.
