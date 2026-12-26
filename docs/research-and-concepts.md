# Strange Turn Of Events: research and concepts

Draft for discussion, 25 December 2026. Nothing here is approved or built yet.

**The brief:** an online, two-player, fantasy co-op game that runs smoothly in Chrome. The players are chained together, the physics feels real, and they solve challenges and puzzles as a pair. Inspired by Bread & Fred and It Takes Two.

## 1. What the research says

### Bread & Fred: take the rope, fix the network

- The tether turns a few simple moves (jump, grab, anchor, swing) into deep teamwork.
- Shacknews reports a single miss costing about 15 minutes. CGMagazine says the game disrespects the player's time.
- The most helpful negative Steam reviews are mostly about online play: lag, disconnects and crashes. One player says the host is fine while the guest lags, even at 20-30 ms ping.
- Online play was added after launch. We should build it first.

### It Takes Two: take the variety and the equal roles

- It has sold over 30 million copies (Wikipedia, April 2026).
- Major mechanics change regularly and fit each chapter's theme. Director Josef Fares argues that repeating a mechanic makes it less special.
- Players hold different, complementary abilities. In the clock level, Cody rewinds time while May clones herself.
- Defeated players return quickly, and optional versus minigames break up the co-op.
- Xbox's article on the follow-up, Split Fiction, describes new mechanics about every 15 minutes.

Ability pairs by chapter. Online guides contradict each other on some of these, so apart from the clock level this table is from my own knowledge of the game.

| Chapter | Cody | May | Why it works |
|---|---|---|---|
| Shed | Throws nails | Swings a hammer | One makes the anchor, the other uses it |
| Tree | Sprays sap | Fires matches | Neither weapon works alone |
| Clock | Rewinds time | Clones herself | Two kinds of timing |
| Snow globe | One magnet pole | The other pole | Same tool, opposite effect |
| Garden | Becomes plants | Water and sickle | One changes, one enables |

### Other co-op games

- **Chained Together** (2024) shows the chain idea has a big audience: about 80,000 players in its first week, according to press reports. It has an easy mode with checkpoints.
- **Unravel Two** uses its tether for puzzles as well as climbing, such as makeshift pulleys made from the two characters.
- **Shadow Puppeteer** first gave its two characters different core moves, and they felt disconnected. The team switched to *shared core moves plus one unique skill each*.
- **We Were Here Forever** follows a useful rule: if players are stuck, the cause should be poor teamwork, not an unclear puzzle.
- **Fireboy & Watergirl** shows that two-player browser puzzles work. Its creator reported over 120 million plays in two years and 23-minute average sessions (2013, self-reported).

### A study of ten pairs of players (Reis et al., University of Lisbon)

- Puzzles where one player simply hands over information scored lowest for feeling connected (3.80 out of 5).
- Puzzles where both players held a hidden piece scored highest (4.65), and were also rated the hardest.
- Waiting around for a partner was a common complaint.

It is a small study, so treat it as a hint rather than proof.

## 2. Design rules

1. **The chain is in every puzzle.** If a puzzle works without the chain, cut it.
2. **Both players act at the same time.** Nobody stands on a button and waits.
3. **Same basic moves, one unique skill each.**
4. **Every chapter changes the rules.** Teach, combine, twist, then move on.
5. **A fall costs 30 seconds at most** in the normal mode.
6. **Failing should be funny.** Tangled chains, dangling and dragging are the comedy.
7. **Voice chat is optional.** Players can point, call out a countdown and emote.

## 3. Three concepts

### A. The Fickle Chain (recommended)

A botched spell shackles two strangers together, and the chain has a mind of its own. **In each chapter it becomes a different kind of chain**, and halfway through, a "Strange Turn" flips the rules.

- **Strength:** the game's name becomes its main mechanic. We get It Takes Two's variety from one object that we keep changing, so much less has to be built.
- **Risk:** each chain type needs its own careful tuning.

### B. The Turning Tower

You climb one huge magical tower that rotates. The pair haul on giant cranks with their chain to turn it, so walls become floors and chandeliers become bridges.

- **Strength:** a striking image and very focused puzzles.
- **Risk:** one idea has to carry the whole game, and it is easy to get disoriented.

### C. Switcheroo

Each hero has strong powers, but the curse keeps swapping them. You constantly teach your partner what you just learned.

- **Strength:** very talkative and funny.
- **Risk:** losing your powers can annoy players, and the chain matters less.

**Recommendation:** build A, and use the best moments of B and C as two of its Strange Turns.

## 4. Concept A in detail

### Heroes

| | Wren, a hedge-witch's apprentice | Bodkin, an empty suit of armour |
|---|---|---|
| Personality | Overconfident, reckless | Polite, anxious |
| Unique skill | **Glow:** ghostly platforms become solid near her lantern | **Heavy:** becomes very heavy for a moment |
| With the chain | Her light travels along it | His weight pulls it |

**Shared moves:** run, jump, grab, brace (dig in as an anchor) and tug the chain.

### Chapters

| Chapter | The chain is... | You use it to... | Strange Turn |
|---|---|---|---|
| 1. The Crooked Steeple | Plain iron | Swing, anchor, act as a pulley | The steeple topples and walls become floors |
| 2. The Mushroom Market | A stretchy vine | Slingshot each other | One of you shrinks to mouse size |
| 3. The Whispering Library | A conductor of light | Wrap it round posts to complete circuits | Your skills swap |
| 4. The Drowned Moon | Weightless | Cross with one on the floor and one on the ceiling | Bracing flips gravity for both |
| 5. The Dragon's Throat | A living dragon's leash | Tangle and ride the dragon | **The chain breaks** |

**The ending:** after hours tied together, you are suddenly apart and the jumps you relied on are impossible. To finish, both players must choose to link up again.

### Example puzzles

**The Bell Lift (chapter 1).** The chain hangs over a beam. Bodkin goes Heavy to hoist Wren, but the ledge she needs is solid only while her lantern is close. He must stop her at the right height, and she must call it.

```
        ====o==== beam
        |       |
        |      Wren *   . . . . ghost ledge (solid near her light)
        |
      Bodkin (Heavy: goes down, Wren goes up)
   ##########
```

**Slingshot Stall (chapter 2).** One braces while the other runs back to stretch the vine. On release the runner flies, and drags the bracer along behind.

**Two Halves of a Rune (chapter 3).** Each player sees different symbols on the same posts. The chain must be wrapped round the posts in an order that neither can work out alone.

### Shape of a session

- Chapters of roughly 15-25 minutes, so one fits in an evening break.
- Optional versus minigames, such as a chain tug-of-war.
- Two modes: **Story**, with frequent shrines, and **Cursed**, with long falls for Bread & Fred fans.

## 5. Making it smooth in Chrome

### My calls

- **2D side view with layered, softly lit art.** It downloads faster, runs on weaker laptops, and makes swinging easier to read than 3D.
- **Join by link.** Create a room, send the link, play. No account or install.
- **"Realistic" means believable.** The chain has weight, slack, swing and tension, but it is tuned for control. Pure realism tends to feel sluggish.

### Two players sharing one chain

This is the hardest technical part. Networking expert Glenn Fiedler calls physics objects joined by constraints "a very difficult situation."

| Approach | Good | Bad |
|---|---|---|
| One player's computer runs the game | Simplest | The guest feels lag: the complaint Bread & Fred gets |
| A server runs the game | Fair to both | Both feel some lag, and servers cost more |
| **Both computers run the same game, exchange button presses and correct mistakes (rollback)** | Your own moves respond at once, with tiny data use | Hardest to build, and physics must match exactly |

**Recommendation:** the third option.

- The Rapier physics engine states that its browser version gives identical results across machines, given the same version and setup order.
- One open-source project measured about 10 ms to redo 8 steps with 200 physics objects on a desktop. We should need far fewer objects.
- Players connect directly (WebRTC), with a relay as backup. General estimates say 15-20% of connections need one.
- PixiJS is a good fit for drawing: it is light and fast for 2D.

**Fallback:** LEGO Voyagers shipped without exact matching. Each machine simulates locally and is nudged towards the network state.

### Proposed targets

- 60 frames per second on an ordinary laptop
- Under 10 MB before you can start playing
- Good at 100 ms ping, playable at 150 ms

### Test the risk first

Before any art or levels: one grey room, two blocks and a chain, played over a simulated bad connection. If swinging together isn't fun there, we change the plan while it is still cheap.

## 6. Suggested first version

Chapter 1 only: the Crooked Steeple, with online rooms, both heroes, about six puzzles and the toppling-tower turn. That is enough to learn whether two people want to keep playing.

**Leave out for now:** accounts, matchmaking with strangers, phones, more than two players, level editor.

## 7. Gaps in the research

- Several interviews and reviews blocked access (GameSpot, VentureBeat, EA and Epic articles). The points from Hazelight come from Wikipedia and Xbox Wire.
- The guest-lag explanation for Bread & Fred is inferred from player reports, not confirmed by its developers.
- One web search found no video game with this exact title. That is not a trademark check, so do one before launch.

## Sources

- Bread & Fred: [Epic](https://store.epicgames.com/p/bread-and-fred-1db362), [Steam reviews](https://steamcommunity.com/app/1607680/negativereviews/?browsefilter=toprated&filterLanguage=english), [Shacknews](https://shacknews.com/article/135585/bread-and-fred-review-score)
- It Takes Two: [Wikipedia](https://en.wikipedia.org/wiki/It_Takes_Two_(video_game))
- Split Fiction: [Xbox Wire](https://news.xbox.com/en-us/2025/03/05/split-fiction-josef-fares-interview/)
- Chained Together: [Wikipedia](https://en.wikipedia.org/wiki/Chained_Together)
- Unravel Two: [Gaming Trend review](https://gamingtrend.com/feature/reviews/you-and-me-till-the-end-unravel-two-review/) (search summary only)
- Shadow Puppeteer: [Game Developer](https://gamedeveloper.com/design/tagalong-trap-part-2-creating-co-op-experiences)
- We Were Here Forever: [Xbox Wire](https://news.xbox.com/en-us/?p=190237)
- Fireboy & Watergirl: [MCV](https://www.mcvuk.com/playing-with-friends-equals-gaming-success/)
- Player study: [Reis et al.](https://techandpeople.github.io/downloads/AsymmetryOfInformation_Reis_et_al.pdf)
- LEGO Voyagers networking: [Unity](https://unity.com/en/blog/light-brick-studio-lego-voyagers)
- Networked physics: [Gaffer On Games](https://gafferongames.com/post/introduction_to_networked_physics/)
- Physics determinism: [Rapier](https://rapier.rs/docs/user_guides/javascript/determinism/)
- Rollback measurements: [gamesaloon-rollback](https://github.com/Etcito/gamesaloon-rollback)
- Relays: [Cloudflare](https://blog.cloudflare.com/webrtc-turn-using-anycast/), [DEV Community estimate](https://dev.to/deepak_mishra_35863517037/spanning-the-globe-geo-routing-and-scalable-turn-architectures-257o) (search summary only)
