# 5liga-pipeline

Background data-collection and scoring service for the 5Liga fantasy football
platform. Runs **outside** the main Lovable app on its own Node.js host
(Railway, Fly.io, Render, a VPS, etc.) and writes to the same Supabase project.

## What it does

| Job | Schedule | Purpose |
| --- | --- | --- |
| `schedule_sync` | `0 6 * * *` | Pull EPL + La Liga fixtures from API-Football → upsert into `matches` |
| `pre_match` | every 30 min | Flip `scheduled` matches kicking off in <2 h to `live` |
| `live_poll` | every 5 min | For all `live` matches, refresh score + per-player stats from API-Football |
| `post_match` | every 10 min | For matches finished in last 4 h, scrape **all** sources (api_football, fbref, sofascore, whoscored) |
| `gameweek_final` | `0 3 * * *` | When every match in a (league, season, gw) is finished → mark stats final, run scoring, update `entries.total_points` and `scores` |

Every tick is logged to the `pipeline_runs` table with attempted sources,
successful sources, players updated, entries scored, duration and error.

## Tables it writes to

Created by the migration in the main Lovable project:

- `matches` — fixture list keyed by `external_id` (API-Football fixture ID).
- `raw_player_stats` — one row per **(match × player × source)**. Source
  priority lets the scorer pick the best available data for each player.
- `pipeline_runs` — audit log for every scheduler tick.

It also writes to existing tables:
- `player_match_stats`, `scores`, `entries.total_points` — during scoring.

## Setup

```bash
cd pipeline
cp .env.example .env
# fill in SUPABASE_SERVICE_KEY (Project settings → API → service_role)
# fill in API_FOOTBALL_KEY (RapidAPI api-sports.io)
npm install   # also runs `playwright install chromium`
npm run dev   # starts the scheduler in watch mode
```

For production:

```bash
npm run build
npm start
```

## Running a single job

Useful for backfills or smoke tests:

```bash
npm run run-once schedule_sync
npm run run-once live_poll
npm run run-once post_match
npm run run-once gameweek_final
```

## Source priority (lowest wins when merging)

| Source | Priority | Notes |
| --- | --- | --- |
| api_football | 1 | Authoritative, used live and post-match. |
| fbref | 2 | Scraped via Playwright. URL must be supplied as `AUX_FBREF_<external_id>`. |
| sofascore | 3 | Plain JSON API call. Event ID supplied via `AUX_SOFASCORE_<external_id>`. |
| whoscored | 4 | Best-effort, often blocked. URL via `AUX_WHOSCORED_<external_id>`. |

The auxiliary `AUX_*` env vars are a temporary mapping. If you want this
to be data-driven, add `fbref_url`, `sofascore_event_id`, `whoscored_url`
columns to the `matches` table and update `postMatchCollection.ts` to read
from those instead.

## Deployment notes

- The service must run continuously — `node-cron` is in-process.
- One instance only; running two will double-fire jobs. Use a single replica
  with health-check restart.
- Service-role key is required (writes bypass RLS). Keep it out of git.
- Playwright needs Chromium — `npm install` installs it via the
  `postinstall` hook. Most Node base images need
  `apt-get install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libasound2`.

## Project layout

```
pipeline/
├── src/
│   ├── index.ts              # entrypoint, starts scheduler + signal handling
│   ├── scheduler.ts          # node-cron job registration with overlap guard
│   ├── cli.ts                # one-shot runner
│   ├── config.ts             # env loading + source priority
│   ├── db.ts                 # Supabase service-role client
│   ├── logger.ts             # winston
│   ├── runs.ts               # pipeline_runs helpers
│   ├── types.ts              # shared types
│   ├── jobs/
│   │   ├── scheduleSync.ts
│   │   ├── preMatchActivation.ts
│   │   ├── livePoll.ts
│   │   ├── postMatchCollection.ts
│   │   ├── gameweekFinaliser.ts
│   │   └── scoring.ts
│   ├── scoring/
│   │   └── rubric.ts         # mirror of src/lib/scoring-rubric.ts
│   ├── sources/
│   │   ├── apiFootball.ts
│   │   ├── fbref.ts
│   │   ├── sofascore.ts
│   │   ├── whoscored.ts
│   │   └── playwrightBase.ts
│   └── storage/
│       └── rawStats.ts       # upsert into raw_player_stats
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```
