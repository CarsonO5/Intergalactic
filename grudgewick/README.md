# Grudgewick

A small 2D harbor town where 10 AI characters live, work, gossip and hold extremely petty grudges while you watch.

## Run it

```bash
cd grudgewick
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. It starts in **mock mode**: canned lines, no key needed, no spending.

### Go live with Claude

In `.env`, set `ANTHROPIC_API_KEY` and `MOCK_CLAUDE=false`, then restart. The live town has its own save file, so it starts from day 1.

Check the cost first with `npm run measure`. It runs 20 conversations plus a few of each other kind of call, then prints the average cost of each and an estimate for a full town day. It counts against the same daily cap as the town.

## Watching

| Do this | To see |
|---|---|
| Click a person or their name | Mood, goal, secret, memories and feelings |
| Drama, Who hates who, Front page | The feed, the relationship web and Imogen's newspaper |
| The buttons under the map | Power cuts, lost wallets, festivals, letters and strangers |
| `V` or "Recording view" | A clean 9:16 frame. `Esc` leaves it. |
| Space | Pause |

For a full-size vertical recording, open http://localhost:5173/#record in a 1080 by 1920 window.

## Spending

Settings live in `.env`:

| Setting | Default | |
|---|---|---|
| `DAILY_BUDGET_USD` | 1.00 | Hard cap per real calendar day |
| `MAX_CALLS_PER_DAY` | 300 | Every attempt counts, retries included |
| `RUN_UNWATCHED` | false | With no browser open, calls stop and town time stands still |
| `DAY_LENGTH_MINUTES` | 20 | Real minutes per town day. Nights are fast-forwarded. |
| `MODEL_FAST` | claude-haiku-5-5 | Plans, conversations, reactions |
| `MODEL_DEEP` | claude-sonnet-5-6 | Nightly reflection, newspaper |

Prices are in `config/pricing.ts` with the date they were checked. A model without a price there is refused.

When a cap is hit the town carries on with its routines and scripted small talk.

## How it works

- `server/town/world.ts` runs everything: clock, walking, routines, who talks to whom, and what each reply is allowed to change.
- `server/ai/callClaude.ts` is the only file that talks to Claude. It reserves the worst-case cost before each attempt and records the real cost after.
- `server/ai/brain.ts` turns the state of the town into the five kinds of request.
- `server/town/facts.ts` holds what really happened. Each character's version lives in their own memories, and a false version can never become true by being repeated.
- `server/town/characters.ts` is the cast. `config/town.ts` is the town's name.

Saves are in `data/`. Delete that folder to start the story over. That also clears the spending record, so today's cap starts again from zero.

## Checks

```bash
npm test
npm run typecheck
```
