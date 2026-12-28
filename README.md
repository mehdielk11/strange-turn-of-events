# Strange Turn Of Events

A game for two. Wren and Bodkin are chained together and have to cross a room neither could cross alone: one holds on
while the other swings, climbs or is hoisted up.

One of you makes a room and sends the other its link. You choose heroes, press Ready, and play, each on your own
computer. Its rooms come one after another. For now they are the first four rooms of the story,
which are still being worked on, and a small room to try out a bell. The game is
not on the internet yet: you start it yourself.

## Start

You need [Node.js](https://nodejs.org) (tried with version 26) and Google Chrome. Open a terminal in this folder:

```
npm install
npm run online
```

The second command builds the game, starts it on this computer and shows an address, `http://127.0.0.1:8787`. It needs no
account. To stop the game, press `Ctrl` + `C` in the terminal.

**To try it alone,** open the address in Chrome and press **Play together**. Copy the link into a second window and press
**Join** there. Put the windows side by side with `Windows` + `←` and `Windows` + `→`: a hidden one pauses the game for
both.

### On two computers in one home network

1. On the first computer, start the game so that others in the network can reach it:

   ```
   npm run online -- --ip 0.0.0.0
   ```

   If Windows asks, allow Node.js on **private networks**.
2. It shows several addresses. Take the one that begins with `192.168.` or `10.`, such as `http://192.168.1.3:8787`, and
   open it **on this computer too**. The link you send begins with the address you opened, and `127.0.0.1` would lead your
   friend to their own computer.
3. Press **Play together** and send the link. At such an address Chrome does not let a page copy, so the link gets
   selected and you press `Ctrl` + `C`.

The first time after Chrome was started, connecting may take a few seconds.

## Keys

With a friend far away, each player has the whole keyboard. A gamepad works too, beside it: plug it in and press any button on it. Hold `Tab` in the
game to see all of this.

| | Keyboard | Gamepad |
|---|---|---|
| Move | `A` `D` or `←` `→` | left stick |
| Jump | `Space`, `W` or `↑` | `A` |
| Brace: stand firm and hold the chain | `S` | left trigger |
| Tug the partner; in the air, climb the chain to a partner who braces or holds on to a wall | `E` | `X` |
| Hold on to a wall or a ledge, for three seconds at most; jump to hop off | `C` or `Shift` | right trigger |
| Wren: hold up the lantern, which makes ghost platforms near her solid | `F` | `B` |
| Bodkin: be heavy, for as long as you hold it | `F` | `B` |
| Back to the start of the room, when both hold it for half a second | `Backspace` | |

To tell your partner something without a microphone:

| | Keyboard | Gamepad |
|---|---|---|
| Point: a marker where your hero is, or at the mouse if you have just moved it | `Q` | `Y` |
| Count "3, 2, 1, GO!" for both at the same time | `R` | up on the D-pad |
| Cheer, say sorry, laugh, panic | `1` `2` `3` `4` | |
| All sound off, and on again, in your own window | `M` | |

`Escape` opens the menu, with **Restart room**, **Settings** and **Leave the game**. With a friend far away the game goes on
meanwhile. The keys of the first table, except `Backspace`, can be changed under **Settings**, **Change keys**.

### On one keyboard

**Play on one keyboard** needs no friend's computer and no network. `Escape` stops the game for both.

| | Wren | Bodkin |
|---|---|---|
| Move | `A` `D` | `←` `→` |
| Jump | `W` | `↑` |
| Brace | `S` | `↓` |
| Tug or climb | `E` | `.` |
| Hold on to a wall | `Q` | `,` |
| Glow or go heavy | `F` | `/` |
| Back to the start of the room, held for half a second | `Backspace` | `Backspace` |

The tables name the keys of an English keyboard. On another one the same places count, and the game shows what is
printed there.

After four falls or restarts in one room a ghostly crow shows where to look next.

Sound begins when you first press a key or click on the page. With two windows on one computer, turn one of them off.

The ring beside a hero's head is the grip that is left. It fills up again on the ground. Heavy or glowing hands can't hold
on.

When both stand by the green flag for half a second, the next room begins. Each browser remembers the furthest room it has
come to, and the next game begins there: if the two of you are not equally far, in the earlier of the two rooms. After the
last room, **Play again** and the next game begin with the first.

## When something goes wrong

- **A tab gets hidden:** the game pauses for both and goes on after a 3-2-1 when both are back.
- **A page is closed or reloaded, or the internet breaks off:** the other one waits for a minute. Whoever reloads, or
  opens the link again in the same browser, in that tab or a new one, is back in the game. The room that you were in then
  starts from its beginning.
- **Nobody came back in time:** the other one is back in the lobby, with the link, and both can begin again there. The link
  works until ten minutes after both have left.
- **Hide my address,** under Settings, needs a relay, which there is only once the game is on the internet with a key for
  one. Until then the game says that it cannot hide the address.

## What to try

- **The Snap.** Walk to the cauldron. Once you are both near it you are chained together, and leave up the stairs.
- **First Steps.** One braces near the edge. The other drops off it and swings, left and right, to the stairs. Then that one
  braces, and the first drops off and climbs the chain: hold tug. At the second gap, brace a step back from the edge.
- **Rotten Floors.** Bodkin stands on a cracked floor and goes heavy for half a second. Wren braces near the hole and holds
  him, and he swings to the stairs at the side.
- **Ghost Stairs.** Wren holds up her lantern, and both can stand on the platforms near her. They are gone as soon as she
  lowers it or is more than 4 m away. The last door is there only in her light too, so she stays a step behind.
- **The bell.** Up the stairs to the ledge. One jumps over the clapper, so that the chain hangs over it, and the other
  steps off. Then both push the same way, in time with the clapper. The way out is open all the time.
- **Fall.** Nothing is lost: you both come back where you last stood safely. When stuck, both hold `Backspace`.

In the grey room, which is only at `/grey.html` (see below):

- **Hoist.** Wren jumps over the beam on the right. Bodkin goes heavy on the other side and sinks, which lifts Wren.

## The grey room without a room server

To feel out the movement with one keyboard and an imitated slow connection, run `npm run dev` and open
`http://localhost:5173/grey.html`. (With `npm run dev` alone, **Play together** finds no server.) Press **Start the grey
room**; player 2's window opens on the right half of the screen. **Keep both windows in view**: a hidden one stops, and
the other waits for it.

It does not matter which of the two windows is in front:

| | Wren (player 1) | Bodkin (player 2) |
|---|---|---|
| Move | `A` `D` | `←` `→` |
| Jump | `W` | `↑` |
| Brace | `S` | `↓` |
| Tug or climb | `E` | `.` |
| Hold on to a wall | `Q` | `,` |
| Glow or go heavy | `F` | `/` |
| Back to the start, held for half a second | `Backspace` | `Backspace` |

To try out another room by itself, add its number: `/grey.html?room=1` is the first room of the game.

Moving a slider in one window sets both.

- **Ping** is how long a message takes to the other player and back, in thousandths of a second (ms). Up to about 30
  is a friend nearby, 100 is one far away, 150 and more is one on another continent.
- **Loss** is how many messages never arrive. A good connection loses almost none; 2% is bad wifi.

Your own hero answers your keys equally fast at almost any setting. Only with both sliders near their far end does the
game stop for a moment now and then, to wait for the other player. With a high ping your partner may be corrected now and
then: **replayed/s** counts the steps the game had to work out again because your partner did something unexpected.

## Putting it on the internet

Nobody has done this yet, so take these steps as a plan. They publish the game from your own Cloudflare account.

1. Make an account at [dash.cloudflare.com](https://dash.cloudflare.com). The free plan should do for two players: see
   "What it may cost" below.
2. In this folder, connect the terminal to the account. A browser page asks you to allow it:

   ```
   npx wrangler login
   ```
3. Build the game and publish it:

   ```
   npm run deploy
   ```

   A new account is asked for a `workers.dev` name first. It becomes part of the game's address, and everybody who gets a
   link sees it, so don't take your own name if you don't want that. At the end the command shows the address.
4. Some networks let two computers talk only through a relay, and so does **Hide my address**. In the dashboard, look for
   **Realtime**, then **TURN**, and create a key. It has an id and a secret token. Give both to the game; each command asks
   for one:

   ```
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_TOKEN
   ```

   Never write the token into a file that is committed. The relay can cost money: see below.
5. To publish a change, repeat step 3. Players who have the old version open are asked to refresh.

### What it may cost

As Cloudflare had it in December 2026:

- **The game and its room server** cost nothing on the free plan. When its daily amount is used up (100,000 requests, or
  13,000 GB-s of rooms being open), players can't reach the server until midnight UTC (00:00). Games that are going on are
  played to their end.
- **The relay** is free for the first 1,000 GB a month and then costs $0.05 per GB. **Nothing stops it at any amount.** The
  game gives access only to players who have a seat in a room, and to each visitor ten times a minute at most, but that is a
  brake and no limit.
- **To be told in time,** open **Manage Account**, **Billing**, **Billable Usage** in the dashboard and press **Create budget
  alert**. It sends an email once the sum you choose is passed, up to a day late, and stops nothing. If your account does not
  have it, look for **Usage Based Billing** under **Notifications**.
- **To stop the relay,** delete its key under **Realtime**, **TURN**. The game goes on without: most players connect
  directly.

### After publishing

Check what cannot be checked on one computer:

- [ ] Both open the lobby, wait there for ten minutes without pressing anything, and are still connected: then they choose
  heroes and play
- [ ] Two computers on two different internet connections find each other and play
- [ ] A phone's hotspot on one side, and a network at work or school, as these often need the relay
- [ ] **Hide my address** on: the game connects, and is still quick enough
- [ ] A Mac with an Apple chip and a Windows computer play the whole room together without corrections that never end
- [ ] A laptop that was closed for a minute comes back with the same link

## Checks

```
npm test             rules, connection and drawing, without a browser (one to two and a half minutes)
npm run test:rooms   all searches for dead ends and short cuts in the rooms (about two minutes); run it after changing a room
npm run e2e          checks in real Chrome (about four minutes)
npm run e2e:speed    speed in real Chrome (under a minute)
```

The last two open and close Chrome windows by themselves. For the speed checks, unlock the screen, plug the computer in,
close other programs and leave it alone.

`npm run e2e` checks that two Chrome windows and Node work out exactly the same result from 10,000 recorded steps, and one
from a chapter played to its end twice, that two windows finish the room in step at 100 ms ping and 2% loss, and that
closing and reopening a window works. It also
runs the room server on this computer and checks that two pages find each other through it, play in step over a direct
connection, and get over a network that goes away. The rest goes through the game as players do: from the first page
over the link to playing, by keyboard alone, and through everything under "When something goes wrong".
`npx playwright test rtc`, `npx playwright test lobby` and `npx playwright test signals` run only those.

## Measured

Laptop with an Intel Core i7-11370H, Intel Iris Xe and NVIDIA GeForce RTX 3050 graphics, 16 GB memory, a 1920 x 1080
screen at 60 Hz, Windows 11, Chrome 158, on 26 December 2026.

| | Measured | Limit |
|---|---|---|
| One step of the game (there are 60 a second), usually | 0.04 to 0.05 ms | 2 ms |
| Working out 10 steps again, 99 times in 100 | under 1.5 to 1.7 ms | 8 ms |
| The slowest frame while one room gives way to the next, the first time included | 1.9 to 3.5 ms of work | 8 ms |
| Frames a second that the game plays and draws, in both windows at 100 ms ping and 2% loss | 53.7 to 56.4 | 58/60 of an empty page |
| Frames a second of an empty page at the same moment | 53.9 to 56.4 | |

The first two are from 14 runs, without the first second of play. The frames are from 7 runs.

**These numbers were taken while the screen was locked and off.** Chrome then has no real screen to keep time with. So
the frame rate shows that the game keeps up with an empty page, but not yet how it runs on a lit screen. Run
`npm run e2e:speed` with the screen on to find out.

## Not tested

- A real gamepad: the checks imitate one
- Apple computers, and any browser other than Chrome on Windows
- A real internet connection, and the relay: the slow line is imitated on one computer
- Two different computers giving the same result: so far it was always the same computer
- 144 Hz screens, and any other than the 60 Hz screen above
