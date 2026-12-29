# Strange Turn Of Events

A game for two. Wren the witch and Bodkin the knight are chained together and have to get up a crooked tower that neither
could climb alone: one holds on while the other swings, climbs or is hoisted up.

One of you makes a room and sends the other its link. You choose heroes, press Ready, and play, each on your own
computer. Or you share one keyboard. The tower is 300 m high, and it is a long way down. **Play it at [strange-turn-of-events.vercel.app](https://strange-turn-of-events.vercel.app)**, in Chrome.

![The title page](docs/pictures/title.webp)
![The Last Beam](docs/pictures/last-beam.webp)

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
| Hold on: on the ground you stand firm and hold the chain, in the air you grab a wall or a ledge for three seconds at most; jump to hop off | `S`, `↓` or `Shift` | either trigger |
| Tug the partner; in the air, climb the chain to a partner who holds on | `E` | `X` |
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

**Settings** is also where Wren and Bodkin get other names, of up to 12 letters. With a friend far away both see the same
ones: each player names the hero they play, or else the friend's name for that hero counts.

### On one keyboard

**Play on one keyboard** needs no friend's computer and no network. `Escape` stops the game for both, and so does another
window in front. How far the two of you have come is kept apart from what you play with a friend far away.

| | Wren | Bodkin |
|---|---|---|
| Move | `A` `D` | `←` `→` |
| Jump | `Space` or `W` | `↑` |
| Hold on | `S` | `↓` |
| Tug or climb | `E` | `.` |
| Glow or go heavy | `F` | `/` |
| Back to the start of the room, held for half a second | `Backspace` | `Backspace` |

The tables name the keys of an English keyboard. On another one the same places count, and the game shows what is
printed there.

After four falls or restarts in one room a ghostly crow shows where to look next.

Sound begins when you first press a key or click on the page. With two windows on one computer, turn one of them off.

The ring beside a hero's head is the grip that is left. It fills up again on the ground. Heavy or glowing hands can't hold
on.

When both stand at the door with the lanterns for half a second, the next room begins. Each browser remembers the furthest room it has
come to, and the next game begins there: if the two of you are not equally far, in the earlier of the two rooms. **Start from the
beginning**, in the lobby, is for who would rather begin with the first. After the
last room, **Play again** and the next game begin with the first.

## When something goes wrong

- **A tab gets hidden:** the game pauses for both and goes on after a 3-2-1 when both are back.
- **A page is closed or reloaded, or the internet breaks off:** the other one waits for a minute. Whoever reloads, or
  opens the link again in the same browser, in that tab or a new one, is back in the game. The room that you were in then
  starts from its beginning.
- **Nobody came back in time:** the other one is back in the lobby, with the link, and both can begin again there. The link
  works until ten minutes after both have left.
- **Hide my address,** under Settings, is chosen before you go into a room. It needs a relay, which there is only once
  the game is on the internet with a key for one. Until then the game says that it cannot hide the address.

## The climb

The tower is 300 m high and has six parts of 50 m, each with its own idea. A few small rooms, where a fall costs nothing,
show what each part asks for. Then comes a climb, where a fall is real: you fall until there is something below, or until
your partner holds on. No fall goes further down than the floor of the part you are in.

Where no jump goes, one holds on at the edge and the other swings. When the holder lets go as the swing goes up, both fly
across. Whoever lands first holds on.

The rail at the right of the picture shows how high you are. The gold mark on it is the highest you have ever been.

**How do you want to climb?** is on the first page. Your friend gets the same with the link.

| | |
|---|---|
| **With lanterns** | You may light two lanterns on each climb, and start again from there |
| **Cursed** | No lanterns |
| **Helping hand** | Hands hold on twice as long, and there are as many lanterns as you like |

To light a lantern, stand side by side on firm stone, Wren glowing and Bodkin heavy, until the ring over you closes. Holding
`Backspace` then leads back to it. Each way keeps its own progress, best height and best time.

Twelve small bells hang where nobody has to go. The game remembers which of them you have found.

## What to try

- **The Snap.** Walk to the cauldron. Once you are both near it you are chained together, and leave up the stairs.
- **First Steps.** One braces near the edge. The other drops off it and swings, left and right, to the stairs. Then that one
  braces, and the first drops off and climbs the chain: hold tug. At the second gap, brace a step back from the edge.
- **Rotten Floors.** Bodkin stands on a cracked floor and goes heavy for half a second. Wren braces near the hole and holds
  him, and he swings to the stairs at the side.
- **Ghost Stairs.** Wren holds up her lantern, and both can stand on the platforms near her. They are gone as soon as she
  lowers it or is more than 4 m away. The last door is there only in her light too, so she stays a step behind.
- **The Bell Lift.** The chain hangs over the wall already, with one of you in the cell on either side. Bodkin goes heavy, breaks
  his floor and sinks: up goes Wren. She climbs onto the wall and braces, and he comes up the chain. Then he breaks the floor
  above the second wall. Land one on each side of it, and do the same once more. The way out is there only in Wren's light.
- **The Great Bell.** One jumps over the clapper from the ledge, so that the chain hangs over it, and the other steps off. Then
  both push the same way, in time with the clapper. At the fifth ring the tower falls over: that is the only way out.
- **Topple.** Nobody can do anything about it. Get up, and walk out through what was the skylight.
- **The Sideways Stair.** The staircase lies on its side, and the windows are pits. Swing over as at the start. Wren's light
  holds the bridge at the chandelier, and at the last window it is she who has to swing.
- **The Last Beam.** Get the chain over the beam. Bodkin breaks the floor below you both, Wren hangs on the far side, and he
  goes heavy and sinks, which hoists her up. The same at the second beam, then over ghost stone to the edge of the tower.
- **The Long Cellar,** 0 m. Swing, let go, hold on: the first real climb.
- **The Rotten Climb,** 50 m. Old planks carry Wren for as long as she likes, and Bodkin only if he is not heavy. Broken ones are
  back after eight seconds.
- **The Ghost Climb,** 100 m. Some ledges are there only in Wren's light, also in the middle of a swing. A hand that glows holds on
  to nothing, so think about who swings.
- **The Bell Loft,** 150 m. Trapdoors, and walls that only a hoist gets you over.
- **The Fallen Hall,** 200 m. The tower lies on its side and is wide: up to three flings in a row, with a small ledge between.
- **The Storm,** 250 m. Gusts of wind. The air stirs before each of them: hold on, or jump with it.
- **Fall in a small room.** Nothing is lost: you both come back where you last stood safely. When stuck, both hold `Backspace`.

## The grey room, without a room server

The grey room is for trying things out. It is not part of the published game.

To feel out the movement with one keyboard and an imitated slow connection, run `npm run dev` and open
`http://localhost:5173/grey.html`. (With `npm run dev` alone, **Play together** finds no server.) Press **Start the grey
room**; player 2's window opens on the right half of the screen. **Keep both windows in view**: a hidden one stops, and
the other waits for it.

It does not matter which of the two windows is in front:

| | Wren (player 1) | Bodkin (player 2) |
|---|---|---|
| Move | `A` `D` | `←` `→` |
| Jump | `Space` or `W` | `↑` |
| Hold on | `S` | `↓` |
| Tug or climb | `E` | `.` |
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

[docs/vercel.md](docs/vercel.md) says how the game is published on Vercel, and how to do it again.
[docs/publishing.md](docs/publishing.md) says how to publish it from a Cloudflare account, what it may cost, and
what to check afterwards. [docs/playtest.md](docs/playtest.md) says how to watch two people play it for the first time.

## Checks

```
npm test             rules, connection and drawing, without a browser (one to two and a half minutes)
npm run test:rooms   all searches for dead ends and short cuts, and every climb played through (up to a quarter of an hour); run it after changing a room
npm run e2e          checks in real Chrome (about half an hour: two windows climb the whole tower)
npm run e2e:speed    speed in real Chrome (about five minutes)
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
screen at 60 Hz, Windows 11, Chrome 158 without a window, on 29 December 2026.

| | Measured | Limit |
|---|---|---|
| One step of the game (there are 60 a second), usually | 0.05 ms | 2 ms |
| Working out 10 steps again, 99 times in 100 | under 1.7 ms | 8 ms |
| Drawing one picture, on average, by room | 1.9 to 3.0 ms | 4 ms |
| The slowest frame on the way from one room to the next | 3.6 to 6.1 ms of work | 8 ms |
| Frames a second that the game plays and draws, in both windows at 100 ms ping and 2% loss | 60 | 58/60 of an empty page |
| Frames a second of an empty page at the same moment | 60 | |
| All files of the game, compressed | 3.0 MB | 3.2 MB |

The screen was unlocked. With a locked screen Chrome has nothing to keep time with, and all pages come to about 54 to 56 frames.

## Not tested

- A real gamepad: the checks imitate one
- Apple computers, and any browser other than Chrome on Windows
- A real internet connection, and the relay: the slow line is imitated on one computer
- Two different computers giving the same result: so far it was always the same computer
- 144 Hz screens, and any other than the 60 Hz screen above
