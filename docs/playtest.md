# Watching two people play

Nobody but computers has played this game yet. What a computer cannot say is whether it is fun. One evening with two people
who have never seen it says more than all the checks.

## Before

- Two people who like each other, on two computers, talking (a call will do). Chrome on both.
- Send the link. Say only: "You are chained together. Get up the tower." Nothing about keys: the game has to tell them.
- The game goes on where these two computers stopped the last time. If somebody has played on them before, press
  **Start from the beginning** under the heroes.
- Leave **With lanterns** chosen. The whole tower may take them two hours or more: agree on when to stop.
- Ask whether you may watch one screen, and write down the time of each new room.

## While they play

Say nothing, also when it hurts. If they are stuck on one thing for five minutes, give one hint and write down which.

Watch for:

| Where | What to see |
|---|---|
| The Snap | Do they find out what each key does? Which do they never try? |
| First Steps | Does somebody brace on the block by themselves? After how many falls? |
| The Long Cellar | How long until the first swing works (aim: five minutes)? Do they find letting go, so that both fly? Do they light a lantern? |
| Rotten Floors | Do they find Heavy, and that he is the one who breaks floors? |
| Ghost Stairs | Does Wren see that the platforms need her light, also while she swings? |
| Bell Lift | Do they see that it goes by weight? Is it clear whose turn it is? |
| The Great Bell | Do they find the rhythm together, and do they count aloud? |
| Topple | Do they laugh, or do they not understand what happened? |
| The other climbs | After a long fall: do they start again at once, or sigh? Do they read what the heroes say? Which leg do they fall from most? |
| The Storm | Do they see a gust coming, and hold on? |
| Sideways Stair, Last Beam | Is it harder in a good way, or only longer? |

- When one falls, do they laugh, blame each other, or sigh? The third is bad.
- Who gives up holding on or bracing too early, and does the other one know why they fell?
- Do they talk to each other? Silence means that one of them carries the other.
- Does either say that it stutters, or that the partner jumps about?

## Afterwards, five questions

1. When did you laugh? When were you annoyed?
2. Which moment could you not have done alone?
3. What did you want to do that the game did not let you?
4. Which room would you leave out?
5. How high did you get, and would you go on tomorrow?

## What to do with the answers

- Stuck for more than five minutes with two pairs: change the room, not the hint.
- A key that nobody finds: show it where it is needed.
- "Again!" after a fall: leave that room alone.

The numbers behind the feel are in `src/sim/tuning.ts`. After changing one, run `npm test` and `npm run test:rooms`: they say
whether each room can still be finished, and still needs both.
