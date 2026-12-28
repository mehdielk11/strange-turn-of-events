# Putting the game on Vercel

The game is at **https://strange-turn-of-events.vercel.app** since 28 December 2026. Its Vercel project is `strange-turn-of-events`, on
the free plan, and its database `strange-turn-of-events-rooms`, Redis' free plan with 30 MB. Both are in Paris, near
the players. The free database allows 30 connections, and every copy of the server uses two of them, and
100 operations a second: enough for friends, not for a crowd.

This is how it was done. Everything Vercel needs is in the project: the page, the room server and their settings.
You need a Vercel account and, from inside Vercel, a small Redis database. The rooms are kept in it, because Vercel runs
several copies of the server and two friends may be on different ones.

1. Sign in at [vercel.com](https://vercel.com/new) with your GitHub account and import `strange-turn-of-events`. Vercel reads
   the settings from `vercel.json`, so change nothing, and press **Deploy**. The page works after this, but making a room does
   not yet.
2. In the project open **Storage**, create a **Redis** database (Redis or Upstash, free plan) and connect it to the project.
   Choose Paris (`cdg1`): the room server runs there, too, as `regions` in `vercel.json` says. Keep the two together.
3. Under **Settings**, **Environment Variables** there must now be one named `REDIS_URL` or `KV_URL`, whose value begins with
   `redis://` or `rediss://`. If it has another name, add `REDIS_URL` with the same value.
4. Under **Deployments** open the newest one and choose **Redeploy**, as a new variable counts only from the next deployment on.
5. Open the address under **Domains** and make a room. Send your friend a link from that address: those of single
   deployments may ask visitors to sign in to Vercel.

From then on every push to `main` publishes the game. Players who have the old version open are asked to refresh.

## If making a room does not work

Open **Logs** in the project and look for a line that begins with `Rooms:`.

- `REDIS_URL is not set`: steps 2 to 4.
- Anything about a connection: the database is asleep, deleted, or in use up to its limit.

## A relay, if two players cannot connect

Some networks let two computers talk only through a relay, and so does **Hide my address**. The game uses Cloudflare's, for
which you need an account there: step 4 in [publishing.md](publishing.md) says how to create a key and what it may cost. Add its
two parts in Vercel as `TURN_KEY_ID` and `TURN_KEY_TOKEN`, the second as **Sensitive**, and redeploy.

## What is different from Cloudflare

- Vercel's free plan ends every connection to the server after 5 minutes. The game opens another one after 4½, and nobody
  notices. A game that is going on does not depend on it, as the two browsers talk to each other directly.
- An open connection counts towards the free plan's memory hours even if nothing is said. Look at **Usage** now and then.
- Vercel's logs of requests are kept for a while and may hold visitors' addresses. The game stores none itself: to
  count how many rooms a visitor makes it keeps a scrambled form, for a minute.

## On this computer

`npm run build` and then `npm run vercel-server` play the game as on Vercel at http://127.0.0.1:8788, with two copies of the
server that take turns. The rooms are in memory, or in the Redis at `REDIS_URL`.

- `npm test` runs the same tests for both servers. With `TEST_REDIS_URL` it tries a real Redis, too. (Microsoft's Garnet
  does as well, if started with `--lua --lua-transaction-mode`: without the second it loses changes.)
- `$env:E2E_SERVER='vercel'; npm run e2e` runs the online checks in Chrome on this server, with sockets that last 15 s.
  One check needs them to last as long as on Vercel: `$env:RENEW_AFTER_MS='270000'; npx playwright test lobby -g sleeps`.
