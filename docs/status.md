# Where the game stands

> **27 December 2026, late: stopped at the usage limit.** This note is newer than the rest of the page.
>
> - On `2026-12-26-chapter-one`: all nine rooms, painted art, sounds, music and help in one game. Release checks: 2.14 MB
>   compressed, 6.9 s from link to playing at 20 Mbps, the whole chapter finished at 100 ms ping and 2% loss without a mismatch.
> - Known failures there: memory grew 2.4 MB in 2.1 minutes (limit about 2.3); Bell Lift has a few states from which the scripted
>   pair does not finish; one search got over the last window of the Sideways Stair without Glow; the Last Beam test names a leg
>   that is gone; the "after the last room" check in `e2e/lobby.spec.ts` has too short a time limit.
> - Unfinished, unreviewed, not merged: `lane-proofs` (room fixes) and `lane-menus` (title, menus, settings, ending).
> - Then: review of rooms 5 to 9, look, sound and menus; final review of the whole game; cleaning up worktrees.

Being worked on again since 27 December 2026; the game can be played to its end. Branch `2026-12-26-chapter-one`.
How to start and play it: `README.md`. Design: `docs/superpowers/specs/2026-12-25-strange-turn-of-events-design.md`.

## Done

- Movement, chain, swinging, climbing, hoisting, Heavy, Grab, Glow, cracked floors, the bell. Reviewed.
- Playing by link: lobby, heroes, pauses, reconnecting, rooms one after another, saved progress. Reviewed.
- Four rooms: The Snap, First Steps, Rotten Floors, Ghost Stairs, and a small room to try the bell. Checked: a swing works wherever the partner braces, letting go is always enough to go on, both copies stay the same at 100 ms ping and 2% loss, and at one stretch of each room after The Snap one hero alone, or both without the skill, did not get through in long searches. **Never played by people.** Speech bubbles are written, but not drawn until Task 6.

## Next, in this order

1. **Two people play the rooms.** Do they find out where to brace? Is swinging fun? Does hoisting go where they expect? Do they want another go after a fall? Change the rooms by the answers.
2. Review Tasks 2 (climbing fix) and 3 of `docs/superpowers/plans/2026-12-26-chapter-one.md`.
3. Tasks 4 to 6: Bell Lift, The Great Bell, Topple, Sideways Stair, Last Beam; signals, help, gamepads and the leftovers of the online part.
4. `docs/superpowers/plans/2026-12-26-look-sound-polish.md`: pictures, sound, menus, publishing. Then the final review of the whole game.

## Known faults

- Ghost Stairs: whether Wren gets both of them up the first stairs while Bodkin does nothing is not settled. The search found no way, but it missed the way for two who both play as well.
- Rotten Floors leads down, although the tower is climbed upwards; the heroes joke about it. There is no sound, and the art is a sketch.
- On a busy computer a few checks in e2e fail now and then and pass alone: the ones that hide and close a tab. In one failure of the hiding check the game ran on for about 4 s after the pause was shown; the cause is not known.
- A partner with a doctored copy of the game can freeze the other one's tab.

## Decisions made without asking

Each with the reason and what it costs if it was wrong.

### 2026-12-26-chapter-one

- Ruling: Task 1 - "remembers the furthest room for the pair": one number per browser (localStorage), pair starts at the lower of both - no accounts, no pair identity - someone replaying with a new friend starts at the friend's room, which is right
- Ruling: Tasks 3-5 - `npm test` runs a tenth of the searches; `npm run test:rooms` runs all of them and is run before every commit that touches a room or the simulation - keeps the everyday suite under a minute - a rare skip is found a little later
- Ruling: Task 2 - a test that nobody gains height by grabbing and hopping along one wall - otherwise Grab skips every room - none
- Ruling: Task 1 starts while the online fix wave is being re-checked - a late finding is fixed on top - possible small rework
- Ruling: `finished` lasts until both hold Reset; the chapter then starts over and the saved room is forgotten - as Play again promised - a pair that restarts by mistake loses its place
- Ruling: Task 2 starts while Task 1 is being reviewed (same pattern as before) - none so far
- Ruling: Minors 1, 2, 5 sent to Task 2's builder ac5c209b2885901af as an extra commit; Minor 3 = 2 m of safe floor beside each spawn, checked by checkRoom; finishing the chapter saves room 0 - all cheap before rooms are written
- Ruling: Task 2 - Grab also on C, besides Shift (Task 6) - five quick Shifts open the Sticky Keys question of Windows - none
- Ruling: Task 2 - room flag "floor comes back when nobody is near" stays unbuilt - falling and Reset are enough unless a room needs it - none
- Ruling: "Heavy breaks a floor by landing" means a fall of 0.72 m or more; softer landings take the half second - an ordinary step down must not break it - none
- Ruling: a small cue on the bell when both push the same way goes into Task 4 (The Great Bell) and sound - none

### 2026-12-26-grey-room

- Ruling: A - use toBeGreaterThan/toBeLessThan pairs - matcher does not exist - none
- Ruling: B - if both ends have invMass 0, solveChain returns both out speeds unchanged - nothing can move - none
- Ruling: C - controller did git init, .gitignore, .gitattributes on main and branched - branch guard - none
- Ruling: D - Math.imul allowed in src/sim - integer, exactly specified, so deterministic - none
- Ruling: E - "inside a box" means hero centre-line penetrating by more than 0.05 m - Rapier allows small contact overlap - might hide tiny overlaps
- Ruling: subagent commits carry their own model's co-author line - it is accurate and comes from their harness - none
- Ruling: Task 2 - tension only acts when a.out + b.out > 0, overriding the plan's "always" - a chain can pull but never push, and the plan's own test says "never pushed out" - none
- Ruling: Task 3 - cornersOf leaves out corners buried in another box (order otherwise kept), so "4 per box" is a maximum - a chain can never touch a buried corner, and bending there would snag - none
- Ruling: Task 4 - climbing allowed when totalTurn <= CLIMB_MAX_TURN 1.75 rad, not only when perfectly straight - a chain over a ledge edge always bends up to 90 degrees there, so the spec's literal rule would make climbing almost never work; over a beam the turn is ~120-180 degrees, so hoists still can't be bypassed - if wrong, one number changes. TELL THE USER (spec wording changes)
- Ruling: Task 4 - bends update right after the physics step (from = positions before it, to = after) - same order in effect, avoids storing previous positions - none
- Ruling: Task 4 - a grounded unbraced hero on a taut chain has weak footing (TAUT_GROUND_ACCEL 8) - with normal ground grip 50 a standing hero would hold a hanging partner without bracing, making Brace pointless and failing the plan's drag test - tuning number
- Ruling: Task 4 - no air braking after leaving a taut chain in the air until landing - otherwise a swing's speed dies the moment the chain goes slack - feel, adjustable
- Ruling: Task 4 - "falling returns within 120 ticks" counts from when neither hero is grounded - the design's 2 s is about falling out of the room, not about being slowly dragged off a ledge first - if wrong, only the test's start point changes
- Ruling: scope of the directive - finish this plan and its final review first, then carry on with the design's later milestones (rooms by link, all of Chapter 1, look and sound, polish) as far as they run on this computer - "great and complete" is more than a grey room - costs extra work if the user only meant the grey room
- Ruling: Task 4 - the ground tug must move an idle partner 0.8 to 1.2 m on the flat; a tugged hero slides briefly without braking - 0.16 m is too weak to be useful - feel, one tuning number; sent with fix round 1
- Ruling: the design asks the user to approve sample images before final art and to play the grey room before milestone 2 - the goal directive says ask nothing and complete the work, so both are skipped; art is drawn by code and easy to change - costs restyling if they dislike it. Must be said in the final message.
- Ruling: art as code-drawn vector shapes and audio synthesised in code, no paid generation services - original, light, no spending of the user's credits - may look plainer than painted art
- Ruling: Task 4 - the grey room may be finished without the hoist - this withdraws my own earlier ruling "the beam needs a hoist" for this room only; it is a practice room for feel, both players and the chain are still needed, and the recorded hoist works. Chapter rooms gate hoists on Heavy with cracked floors and prove it by search (chapter plan updated) - if wrong, the grey room gets a cracked floor once that exists
- Ruling: Task 5 - restarting: each copy proposes a run number; on a hello with a different run both take max(own, theirs)+... converging to one shared run; hello is resent until inputs of that run arrive; optional extra fields on Message allowed if listed - the brief leaves this open - internal detail
- Ruling: Task 5 - a repair after a mismatch may replay more than 10 ticks (33 at most measured, 4.2 ms) - repairs are rare and stay inside the 8 ms budget - a visible hitch on slow computers if repairs were common
- Ruling: Task 5 - "repaired within 60 ticks" applies without loss; with loss the next comparison repairs it - the brief gives no lag for that test - longer wrong picture on bad lines
- Ruling: Task 5 - presses made while `waiting` are dropped unless still held on return - acting seconds later on an old press would be worse
- Ruling: Task 6 - Chrome allows one new window per click, so "Start the grey room" opens player 2's window on the right half and this window becomes player 1 - same result, no blocked pop-up
- Ruling: Task 6 - a win counts once view.won has held for more than 10 ticks (the most a guess can be corrected); running straight through the flag does not count - players stop at the flag anyway - they'd have to step back
- Ruling: Task 6 - ping slider accuracy pulled into the fix round though Minor - the milestone is judged by how lag feels; also frame errors, stale taps, Space on buttons, repeated status (small, same files)
- Ruling: Task 6 - ping 7 to 22 ms over the slider accepted (aim was 15) - the rest is waiting for the other window's next frame, which real play has too
- Ruling: Task 7 - the recorded two-window run feeds presses by tick inside the page (development hook), not by wall clock - real key timing slips a tick on a 57-60 Hz screen and would make the check flaky without saying anything about sync
- Ruling: Task 7 - @playwright/test 1.66.1 added as an exact dev dependency, installed Chrome only - the plan names Playwright without a version
- Ruling: Task 7 - "at least 58 fps" is measured against the screen's own rate: at least 58/60 of it - this screen reports about 57 to 60 Hz - a slow screen would fail an honest game
- Ruling: final review runs on Opus - Fable failed at once (needs paid usage credits; not spending the user's money) - Opus is the most capable model available on this plan
- Ruling: "declined to judge" items all accepted as they are (dragging an idle partner, dropping when tug is let go, lifting a hanging partner a little, swing size, arrow keys not moving sliders, Space not jumping on the shared keyboard, memory plateau) - follow from the spec or are for playtests - single numbers to change
- Ruling: deferred minors follow the final reviewer's triage table - fix now / named milestone / drop - see its report
- Ruling: own hero is smoothed too when the partner's late action moves it - the plan smoothed only the partner; own buttons are never guessed, so no input delay is added - none

### 2026-12-26-online-rooms

- Ruling: Task 2 - pack inputs: 1 byte type, 6 bytes run, 4 last, 1 count, 20 buttons, 4 ack, 2 lead = 38 bytes - keeps the 40 byte limit - lead loses precision nobody sees
- Ruling: Task 3 - src/app/main.ts and its checks move to src/app/grey.ts and /grey.html unchanged; shared parts (frame loop, Motion, Scene, Win, Delivery) go into src/app/game.ts used by both - avoids two copies of the loop
- Ruling: Task 3 - Session's player = the chosen hero
- Ruling: Task 2-3 - e2e uses a separate build mode with the test hooks, served by wrangler dev; the ordinary build is checked to have none
- Ruling: Task 1 starts while the grey room's fix wave is being re-checked - no shared files - a late finding is fixed on top
- Ruling: Task 1 - "same origin only" for sockets means the Origin header's host equals the request's host; a missing Origin is refused - non-browser clients have no business here
- Ruling: Task 1 - POST /api/rooms is limited per visitor address in memory (say 10 a minute), addresses never stored or logged - stops trivial flooding - shared addresses could hit the limit
- Ruling: Task 1 - add `hero: null` ("let go") so two players can swap heroes - otherwise a wrong first click can't be undone - small protocol change, goes with the fix round
- Ruling: Task 3 - the "lost your friend" countdown starts from the direct connection, not the server's `online` - the server notices a vanished computer late
- Ruling: Task 1 - a seat dropped within 5 s of joining with no hero chosen is freed at once - prevents ghosts after a quick refresh - none
- Ruling: Task 1 - relay credentials can be fetched by a program that forges headers - rooms are free to create, so asking for a seat would not stop it either; short life and the per-address limit are the brake; docs/publishing.md tells the user to set a usage alert - possible small relay bill after publishing
- Ruling: Task 1 - version is compared only with an online partner - otherwise two players refreshing after an update lock each other out - none
- Ruling: Task 1 - presence deadline about 150 s with a ping every 25 s - Chrome may slow hidden tabs' timers to one a minute - a vanished partner's seat is held up to 2.5 minutes longer for a newcomer; the owner's token works at once
- Ruling: Task 1's two leftover minors (Visitors failure blocks new rooms; tie on opening time closes the newest socket) go in as Task 2's first small commit, reviewed with Task 2 - cheaper than another round - none
- Ruling: Task 3 - the 60 s countdown ends a lost game with leave(); a new link object = new Session; "Joining..." shows during Chrome's 3-4 s freeze at the first RTCPeerConnection (measured on this computer, cause unknown) - as Task 2's report asks
- Ruling: Task 2 - build id is the time of the build, so two builds of the same files refuse each other - safe side - both players must refresh after any publish
- Ruling: Task 2 - a game whose direct line works goes on when the server frees a seat; it ends when that link is lost or the partner leaves - the server is only an introduction - the seat may meanwhile be taken by a stranger, who then waits in a lobby that never fills
- Ruling: Task 2 - Minor 6 (idle socket reopened) stays: join is sent at once, the note in Task 1's report was mine to loosen - none
- Ruling: Task 2 - a deliberately hostile partner can still freeze the other's page with a doctored world (Rapier never returns) - players are friends by link, the harm is one frozen tab, the cure (simulation in a worker or plain-number repairs) is a large change - someone who shares a link with a hostile stranger may have to close the tab. Report to the user
- Ruling: Task 3 starts while Task 2's fix round is being re-checked - a late finding is fixed on top - possible small rework
- Ruling: Task 3's review and the milestone's whole-branch review (bf365eb..3f67556) run at the same time, one fix wave for both - they look at different things and both are read-only - a fix might be reviewed once instead of twice
- Ruling: each side finds the win by itself, so one could rarely see it alone - goes away with chapter one, where `finished` is part of the shared world - none
- Ruling: seat token also in localStorage per code, returned only for an offline seat - closing the tab and clicking the link again is the commonest way back; the plan's sessionStorage alone broke the spec's promise - on a shared computer someone else could take the seat within the minute
- Ruling: the server asks the seated page "are you there" and waits up to 4 s before giving its seat back to a new tab - trusting "offline" alone lost a race in 1 of 3 runs - "Joining..." can last 4 s after a crash
- Ruling: the relay limit of 10 a minute is shared by people behind one address; whoever is refused plays without a relay for a minute - none for players who connect directly
- Ruling: the re-review's five Minors go into chapter one's Task 6 (it changes the same screens), written into that plan - two of them (focus lands on Back to start; a sleeping friend shown as present after a reload) can meet ordinary players, but only before that task lands

## Small things put off

### 2026-12-26-chapter-one


### 2026-12-26-grey-room

- Task 1: minor (deferred): purity test does not ban globalThis/self/process; strips // inside strings
- Task 1: minor (deferred): view().grounded false at tick 0
- Task 2: minor (deferred): hoist limit switches on abruptly above 0.001 rad (watch for snagging on shallow bends in play)
- Task 2: minor (deferred): unequal weights can slightly exceed 2.5 after correction
- Task 3: minor (deferred): walk test should assert a floor on steps with a bend; no directed test for the "another corner met first" guard (chainPath.ts:75); two heavy tests lack explicit timeouts; A&S citation in math.ts:15 may be wrong
- Task 4: minor (deferred): world.ts:306 0.1 m tolerance in leadsOver belongs in tuning.ts
- Task 4: minor (deferred): setVelocities in world.ts is ~60 lines; extract tug/climb/lift
- Task 4: minor (deferred): pullHeroes leaves after CHAIN_PASSES without converging, uncommented
- Task 4: minor (deferred): save test does not assert that a ledge lift was in progress during some saves
- Task 4: minor (deferred): four pullHeroes unit tests never seen failing
- Task 4: minor (deferred): world.ts:236 sets slide on an airborne tugged partner too; only when grounded would be tidier
- Task 5: minor (deferred): late inputs from a closed window can be taken as the new window's after a very quick double reload (repaired at tick 30); WebRTC gives each connection its own channel, so mostly BroadcastChannel only
- Task 5: minor (deferred): largest valid run number has no usable successor (link.ts:28)
- Task 5: minor (deferred): "same run" assertion in slowLine.test.ts:34 checks nothing (expectInStep watches runs, then runs no frame; helpers.ts:212-215)
- Task 6: minor (deferred): slack drawn chain can jump 0.5-1 m in a frame when a bend appears far from it (7 in 36,000 frames)
- Task 6: minor (deferred): heroes on the same spot hide each other; Bodkin always in front
- Task 6: minor (deferred): a key pressed while Ctrl/Alt/Win is down stays dead until pressed again
- Task 6: minor (deferred): greyRoom hard-coded in startGame/isAtStart; `won` lives in PartnerWindow - both change in milestones 2-3
- Task 6: minor (deferred): errors in message handlers or the delivery timer reach only the console
- Task 7: minor (deferred): both windows share one renderer process because one opens the other (local two-window mode only)
- Task 7: minor (deferred): plain `npx playwright test` runs the speed checks beside the others
- Task 7: minor (deferred): testHook frames list never cleared (development only); a script's catch-up can hide part of a clock shortfall

### 2026-12-26-online-rooms

