# Strange Turn Of Events: design for the first playable version

25 December 2026. **Status: approved 26 December 2026.** Background: [research and concepts](../../research-and-concepts.md).

Items marked **(my call)** were not specified in the brief. Change any of them.

## 1. Intent

Two people open a link in Chrome and play a fantasy adventure chained together. The chain makes them laugh, argue and work things out. The game takes its physical comedy from Bread & Fred and its variety and equal roles from It Takes Two.

**What was asked for:** two players, online in the browser, light, smooth in Chrome, fantasy theme, puzzles and challenges solved together, a chain with realistic physics, fun for both, and the name "Strange Turn Of Events".

**Chosen concept:** The Fickle Chain. The chain becomes something different in each chapter, and a "Strange Turn" flips the rules halfway through.

### This version covers Chapter 1, The Crooked Steeple

It is a complete small game: about 15-25 minutes, six puzzles, one Strange Turn, playable online by link.

### Goals

- Two friends go from link to playing in under a minute.
- Every puzzle needs both players and the chain.
- Swinging and hoisting feel weighty but obey the player.
- It stays smooth at 100 ms ping.

### Not in this version

Chapters 2-5, Cursed mode, versus minigames, accounts, matchmaking with strangers, built-in voice chat, phones and touch, more than two players, solo play, level editor.

### What would make it a failure

- The guest has a worse experience than the host.
- One player waits while the other plays.
- A mistake costs more than 30 seconds.
- One player can solve the puzzles by giving orders.

## 2. Approaches considered

### Concept

| Option | Trade-off | Result |
|---|---|---|
| **The Fickle Chain** | Variety from one changing object, but each chain needs tuning | **Chosen by you** |
| The Turning Tower | Striking, but one idea carries everything | Its best moment becomes Chapter 1's Strange Turn |
| Switcheroo | Funny, but the chain matters less | Its best moment is saved for Chapter 3 |

### Online play

| Option | Trade-off | Result |
|---|---|---|
| One player's computer is in charge | Simplest, but the guest feels lag | Rejected: breaks a core goal |
| A server is in charge | Fair, but both feel lag and it costs more | Rejected |
| **Both run the same game and exchange button presses (rollback)** | Instant response, but both copies must match exactly | **Proposed (my call)** |

If the test in milestone 1 fails, the fallback is local simulation on both sides with gentle correction, as LEGO Voyagers does.

### The chain

| Option | Trade-off | Result |
|---|---|---|
| Many small linked physics bodies | Looks real, but stretches, jitters and slips through walls | Rejected |
| **A maximum-length line that bends around corners, with a separate drawn chain** | Solid, predictable, natural pulleys | **Proposed (my call)** |

The drawn chain hangs, sways and rattles realistically. It is decoration only and never affects the game or needs to match between players.

## 3. Heroes and controls

**Wren** is a reckless witch's apprentice whose spell caused all this. **Bodkin** is a polite, anxious, empty suit of armour who was only passing.

They have the same size, weight, speed and jump. Only the skill differs.

| Action | Keys | Gamepad | What it does |
|---|---|---|---|
| Move | A/D or arrows | Left stick | Run; pump a swing while hanging |
| Jump | Space or W | A | Forgiving: works just after leaving a ledge or just before landing |
| Grab | Hold Shift | Right trigger | Hold a wall or ledge for 3 seconds, then slip |
| Brace | Hold S | Left trigger | On the ground only. A partner can't drag you |
| Tug | E | X | See below |
| Skill | Hold F | B | Glow or Heavy |
| Point | Q | Y | Places a marker both players see |
| Count | R | Up on the pad | Shows "3, 2, 1, GO!" to both |
| Emotes | 1-4 | - | Cheer, sorry, laugh, panic |

**Tug depends on the situation:**

- On the ground: yanks your partner towards you, once per second.
- Hanging from a braced partner: hold it to climb up the chain. The chain may bend over the edge of the ledge your partner stands on, but not over a beam, so it can't bypass hoist puzzles. (Changed while building: a chain over a ledge is never quite straight.)

**Glow (Wren):** she raises her lantern. Ghost platforms within 4 m become solid for both players. Her hands are full, so she can't grab or tug.

**Heavy (Bodkin):** he weighs four times as much, including in mid-air. He walks slowly and can't jump or grab. He breaks cracked floors and pulls the other end of the chain up.

Players choose heroes in the lobby. If both want the same one, the first to pick gets it.

## 4. How the chain behaves

- Maximum length 5 m. A hero is about 1 m tall and jumps about 1.5 m high.
- Slack chain does nothing. A tight chain pulls equally on both ends.
- It bends round corners, beams and pegs, which is what makes pulleys work. It never passes through solid ground.
- It does not collide with the heroes themselves.
- **Friction at bends:** two heroes of equal weight hanging over a beam stay still. When Bodkin goes Heavy he sinks and Wren rises. When he lets go, both stop. That makes hoisting precise. (For the builder: friction over a half-turn must beat small swings but lose to a 4:1 weight difference, so start around 0.2 and stay well under 0.44.)
- It never breaks in Chapter 1.

All numbers in sections 3 and 4 are starting values, kept in one tuning file and adjusted by playtesting.

## 5. Chapter 1, room by room

The story is told without dialogue boxes blocking play: short speech bubbles, under ten words each.

| # | Room | What both players do | Teaches |
|---|---|---|---|
| 0 | **The Snap** | Wren's spell misfires as Bodkin walks past. The chain snaps on. | They are stuck together |
| 1 | **First Steps** (warm-up) | One braces while the other swings across a gap, then they reverse. | Brace, swing, climb |
| 2 | **Rotten Floors** | Bodkin smashes through a floor. Wren must brace above at that moment, then swing him to a side ledge. | Heavy + brace |
| 3 | **Ghost Stairs** | Wren lights the steps under Bodkin while he anchors her across the gaps between. They leapfrog. | Glow + anchor |
| 4 | **The Bell Lift** | See the sketch below. | Hoisting |
| 5 | **The Great Bell** | The chain is slung over the bell's clapper with one hero hanging on each side. They pump in the same rhythm until it rings. | Timing together |
| T | **Strange Turn: The Topple** | The bell tears loose and the tower falls on its side. | - |
| 6 | **The Sideways Stair** | Familiar swings, but windows are pits and chandeliers are bridges. | Relearning |
| 7 | **The Last Beam** | Two beams, one shaft. Each hoist sets up the next, using every skill. | The finale |

Rooms 2-7 are the six puzzles. The chapter ends outside, with the chain sprouting a small green leaf: a hint at Chapter 2.

### The Bell Lift

```
          =====o=====  beam
          |         |
          |        Wren     - - - -  ghost ledge -> exit
   ledge  |
   ####   |
      # Bodkin              (he steps off the ledge)
      #   |
      #   v  Heavy: he sinks and she rises
   ###############
```

1. The chain is thrown over the beam by jumping it from the left ledge.
2. Bodkin steps off and goes Heavy. Wren rises.
3. She calls the stop. He releases Heavy, and both hang still.
4. She raises her lantern. The ledge turns solid and she swings onto it.
5. She braces, and he climbs up after her once the chain is straight.

**If it goes wrong:** they land softly and try again within 10 seconds.

### The Topple

Gravity swings round by 90 degrees and the camera rolls with it. The level itself doesn't move, so walls really do become floors. Players keep control, tumbling through falling books for about 15 seconds. It can't be failed.

### Getting stuck

- Every room can be reset by both players holding Backspace.
- After four failures in a room, a small ghost-crow points at the next useful object.

## 6. Falling and saving

- Each room starts with a shrine that lights when both arrive.
- If either player falls out of the room, both return to the last ledge where they stood together, within two seconds. If that ledge is unsafe, they return to the shrine.
- The falling pair flail, clatter and complain. Failure should be funny.
- Both browsers remember the furthest shrine, so the same pair can carry on another day.

## 7. Playing online

### Joining

1. Player one presses **Play together** and gets a link.
2. Player two opens it. Both choose a hero and press Ready.

Rooms hold exactly two. A third visitor is told the room is full. Links stop working ten minutes after everyone leaves.

### When something goes wrong

| Problem | What players see |
|---|---|
| Partner's connection drops | The game pauses for up to 60 seconds, then they can rejoin with the same link at the last shrine |
| A player switches tab | Paused for both, because Chrome slows hidden tabs |
| Connection is very slow | A small "slow connection" icon; the game slows rather than jumping about |
| Direct connection blocked | It switches to a relay automatically |
| Different game versions | Both are asked to refresh |
| Can't connect at all | A plain message and a Try Again button |

### How it works

- The game advances in fixed steps, 60 per second, identical on both computers.
- Each computer sends only its player's button presses, repeating recent ones in case some get lost.
- Your presses are applied after 2 steps (33 ms). Your partner's are guessed until they arrive, then corrected by replaying up to 10 steps.
- At 100 ms ping a message takes about 3 steps, so usually only 1 step needs replaying. At 150 ms, about 3.
- Twice a second the two computers compare a fingerprint of the game. If they differ, player one's copy is sent across.
- Sounds and particles are triggered only once, even when steps are replayed.

## 8. Look and sound

**Direction (my call):** a storybook at night. Dark ink-like shapes in front, soft painted layers behind, and warm lantern light as the main colour. The chain glows faintly so it always stands out.

- Wren is small, round and orange. Bodkin is tall, angular and blue. They differ in shape as well as colour, for colour-blind players.
- Ghost platforms have a dotted outline when not solid, so they can be seen but clearly not stood on.
- Sound matters most on the chain: clinks when slack, a creak when tight.
- Settings: separate music and effects volume, reduced camera motion (the Topple becomes a fade), and key remapping.

**You will see sample images and approve the look before any final art is made.** All art and audio will be original or licensed for free commercial use.

## 9. Technical design

| Part | Choice (my call) | Why |
|---|---|---|
| Language | TypeScript | Catches mistakes early |
| Drawing | PixiJS 8.24 | Fast 2D, 257 KB compressed |
| Physics | Rapier 2D deterministic build 0.21, exact version locked | Same result on every machine; 919 KB compressed |
| Build and tests | Vite, Vitest, Playwright | Standard and quick |
| Connection | WebRTC direct, with a relay fallback | Lowest delay |
| Hosting | Static site plus a small room server, on Cloudflare | Low cost; relay is close to most players |

The physics and drawing libraries take about 1.2 MB of the 10 MB budget.

### Parts

| Part | Job | Rule |
|---|---|---|
| `sim` | The whole game world: heroes, chain, puzzles | Knows nothing about screen, sound or network |
| `net` | Rooms, connection, rollback, fingerprints | Treats `sim` as a box: step, save, restore |
| `render` | Draws the world and the decorative chain | Reads the world, never changes it |
| `audio` | Plays sounds from world events | Same |
| `input` | Turns keys and gamepad into one small number per step | Same |
| `levels` | Rooms as data files, checked when loaded | No code in levels |
| `server` | Introduces two players to each other | Never sees gameplay |

### Rules that keep both copies identical

- Objects are always created in the same order.
- No clock, no ordinary random numbers and no browser sine/cosine inside `sim`. Randomness comes from a shared seed stored in the world.
- Saving the world includes everything outside the physics engine: chain bends, timers, puzzle state.
- Gravity turns in the Topple using a fixed table of values.

### Privacy

No accounts and no tracking. The server holds only a room code and connection details, and only while the room exists. A direct connection reveals each player's internet address to the other, which is normal between friends; a **Hide my address** setting forces the relay.

## 10. How we'll know it works

### Targets

| What | Target |
|---|---|
| Frame rate | 60 per second on a laptop with built-in graphics |
| First load | Under 10 MB; playable within 10 seconds on a 20 Mbps connection |
| Lag | Good at 100 ms ping and 2% loss; playable at 150 ms |
| Work per step | Under 2 ms normally, under 8 ms when replaying 10 steps |

### Automatic tests

- **Same result:** record button presses, replay them in two separate Chrome windows and compare fingerprints over 10,000 steps.
- **Save and restore:** restoring and replaying gives the same world as never stopping.
- **Chain:** never longer than its limit by more than 2%, never through walls, equal weights hold still, Heavy lifts.
- **Bad network:** full sessions with added delay and lost messages end in matching worlds.
- **Every room can be finished:** a recorded solution for each room runs on every change.
- **Rooms:** joining, a third visitor, dropping out and rejoining.

Windows on Intel/AMD and a Mac with Apple silicon should both be tried by hand, because different processors are the likeliest cause of mismatches. I can only test the first here.

### Playtests

At least three pairs who haven't seen the game. It passes if every pair finishes, most of them laugh, and each pair would play Chapter 2.

## 11. Order of work

Each step must pass before the next begins. I'll keep the project's history in a local git repository from the start (my call).

1. **The grey room.** Two blocks, one chain, a beam and a gap, with two browser windows side by side on your computer and simulated lag. *You play it.* If swinging isn't fun or lag shows, we change course here.
2. **Rooms by link.** Real online play between two computers.
3. **All of Chapter 1 in grey boxes.** Puzzles tested before any art.
4. **Look and sound.** You approve sample images first.
5. **Polish and publish.** Menus, settings, playtests and a public link.

## 12. What I'll need from you

- Your verdict on the grey room, ideally with a friend.
- A Cloudflare account for step 2 onwards. You create it yourself; I'll guide you. Until then everything runs on your computer.
- Approval of the look before step 4.

## 13. Left to the builder

Exact tuning numbers, room dimensions, menu layout, file formats, speech bubble wording, and the internal method for calculating chain bends.
