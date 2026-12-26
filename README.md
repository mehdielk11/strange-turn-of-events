# Strange Turn Of Events

A game for two. Wren and Bodkin are chained together and have to cross a room neither could cross alone: one holds on
while the other swings, climbs or is hoisted up.

This is the first milestone: one plain grey room, to find out whether moving on a chain is fun. Two windows on one
computer stand in for two computers, and sliders imitate a slow internet connection between them.

## Start

You need [Node.js](https://nodejs.org) (tried with version 26) and Google Chrome. Open a terminal in this folder:

```
npm install
npm run dev
```

The second command shows an address such as `http://localhost:5173`. Open it in Chrome and click **Start the grey room**.
Player 2's window opens on the right half of the screen. Put player 1's window on the left half with `Windows` + `←`.
**Keep both windows in view**: a hidden window stops, and the other one waits for it.

To stop the game, press `Ctrl` + `C` in the terminal.

## Keys

Both players share one keyboard. It does not matter which of the two windows is in front.

| | Wren (player 1) | Bodkin (player 2) |
|---|---|---|
| Move | `A` `D` | `←` `→` |
| Jump | `W` | `↑` |
| Brace: stand firm and hold the chain | `S` | `↓` |
| Tug the partner; in the air, climb the chain to a braced partner | `E` | `.` |
| Go heavy, for as long as you hold it | | `/` |
| Back to the start, held for half a second | `Backspace` | `Backspace` |

## What to try

- **Swing.** Bodkin braces on the hanging platform. Wren drops off the edge and moves left and right to swing across.
- **Climb.** One braces on a ledge. The other hangs below and holds tug.
- **Hoist.** Wren jumps over the beam on the right. Bodkin goes heavy on the other side and sinks, which lifts Wren.
- **Finish.** Bring both heroes to the green flag and stay there for a moment.
- **Fall.** Nothing is lost: you both come back where you last stood safely.

Then do it again with a slower connection.

## The sliders

Moving a slider in one window sets both.

- **Ping** is how long a message takes to the other player and back, in thousandths of a second (ms). Up to about 30
  is a friend nearby, 100 is one far away, 150 and more is one on another continent.
- **Loss** is how many messages never arrive. A good connection loses almost none; 2% is bad wifi.

Your own hero answers your keys equally fast at almost any setting. Only with both sliders near their far end does the
game stop for a moment now and then, to wait for the other player. With a high ping your partner may be corrected now and
then: **replayed/s** counts the steps the game had to work out again because your partner did something unexpected.

## Checks

```
npm test             rules, connection and drawing, without a browser (under half a minute)
npm run e2e          checks in real Chrome (about a minute and a half)
npm run e2e:speed    speed in real Chrome (half a minute)
```

The last two open and close Chrome windows by themselves. For the speed checks, unlock the screen, plug the computer in,
close other programs and leave it alone.

`npm run e2e` checks that two Chrome windows and Node work out exactly the same result from 10,000 recorded steps, that
two windows finish the room in step at 100 ms ping and 2% loss, and that closing and reopening a window works. It also
runs the room server on this computer and checks that two pages find each other through it, play in step over a direct
connection, and get over a network that goes away. `npx playwright test rtc` runs only those.

## Measured

Laptop with an Intel Core i7-11370H, Intel Iris Xe and NVIDIA GeForce RTX 3050 graphics, 16 GB memory, a 1920 x 1080
screen at 60 Hz, Windows 11, Chrome 158, on 26 December 2026.

| | Measured | Limit |
|---|---|---|
| One step of the game (there are 60 a second), usually | 0.04 to 0.05 ms | 2 ms |
| Working out 10 steps again, 99 times in 100 | under 1.5 to 1.7 ms | 8 ms |
| Frames a second that the game plays and draws, in both windows at 100 ms ping and 2% loss | 53.7 to 56.4 | 58/60 of an empty page |
| Frames a second of an empty page at the same moment | 53.9 to 56.4 | |

The first two are from 14 runs, without the first second of play. The frames are from 7 runs.

**These numbers were taken while the screen was locked and off.** Chrome then has no real screen to keep time with. So
the frame rate shows that the game keeps up with an empty page, but not yet how it runs on a lit screen. Run
`npm run e2e:speed` with the screen on to find out.

## Not tested

- Apple computers, and any browser other than Chrome on Windows
- A real internet connection: the slow line is imitated on one computer
- Two different computers giving the same result: so far it was always the same computer
- 144 Hz screens, and any other than the 60 Hz screen above
