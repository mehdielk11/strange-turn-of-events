# Putting the game on Cloudflare

The game is published on [Vercel](vercel.md). Nobody has done it on Cloudflare yet, so take these steps as a plan. They publish the game from
your own Cloudflare account.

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

## What it may cost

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

## After publishing

Check what cannot be checked on one computer:

- [ ] Both open the lobby, wait there for ten minutes without pressing anything, and are still connected: then they choose
  heroes and play
- [ ] Two computers on two different internet connections find each other and play
- [ ] A phone's hotspot on one side, and a network at work or school, as these often need the relay
- [ ] **Hide my address** on: the game connects, and is still quick enough
- [ ] A Mac with an Apple chip and a Windows computer play the whole chapter together without corrections that never end
- [ ] A laptop that was closed for a minute comes back with the same link

## Still untested

The game has only ever run on one Windows computer, though since 28 December 2026 with the server on Vercel, too:

- Cloudflare itself: publishing, its servers and its free plan
- a real relay, with a real key
- two computers, two internet connections, wifi and phones' hotspots
- Apple computers. Both players' computers must work out exactly the same numbers. The game compares them all the time and
  repairs what differs, but with two kinds of processors nobody has seen it do so
- screens with 120 or 144 Hz, and browsers other than Chrome
