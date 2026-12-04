<p align="center">
  <img src="public/logo.svg" alt="Overtrick" width="392" />
</p>

# Overtrick · TKU BridgeTable

**A real-time online bridge club: four-player tables, robot partners, board history and club events, running on Cloudflare Workers and Durable Objects.**

Overtrick is the platform's name; the repository, Worker and package keep the original name, TKU BridgeTable. It was built for the Tamkang University Bridge Club (TKU), the first club on the platform, as a members-only alternative to opening private tables on Bridge Base Online (BBO). The same Worker is also the backend for the sister site [TKU BridgeHall](https://github.com/GeneCLee6/TKU-BridgeHall) (shared accounts, handbook content and AI document import).

**Live:** https://tku-bridge-table.genelee-pro.workers.dev (the public page is [`/about`](https://tku-bridge-table.genelee-pro.workers.dev/about); playing needs a club account approved by an admin)

<p align="center">
  <img src="tests/visual/__screenshots__/table-play-desktop.png" alt="The BBO-style table during play: the robot TKB is dummy in the north seat, chat in the side panel" width="800" />
  <br />
  <sub>The table during play (a baseline from the visual regression suite, rendered with test fixtures).</sub>
</p>

## What it does

- **Real-time bridge for four**: open a table, sit down, and boards are dealt and scored automatically (duplicate scoring, vulnerability rotation). The bidding box, play, claims and undo requests follow BBO's conventions; spectators can watch.
- **Robot players (TKB)**: fill one to three empty seats with a rules-based robot that bids in one of four systems (the club's own system, 2/1 Game Forcing compatible with BBO's GIB, SAYC, or Precision), alerts and explains its calls, and defends with the club's signals.
- **Board history**: every finished board is saved with a hand diagram, the auction, trick-by-trick replay, LIN export and a link to BBO's Handviewer.
- **Club life**: challenges and team matches, practice tables, puzzles, direct messages and notifications. Newer features (forum, pairs events, rankings, tournaments, a cross-club lobby) sit behind per-club feature flags.
- **Accounts and admin**: invite code plus admin approval, passwords, Google or LINE sign-in and optional two-step sign-in; admins manage members, permissions and limits. Other clubs can apply to join the platform, each with its own isolated storage.
- **Installable PWA** with light and dark themes. The UI is available in the club's six languages (Traditional and Simplified Chinese, English, Vietnamese, Japanese and Korean).

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript (strict), Vite, styled-components, React Router |
| Backend | Cloudflare Workers, Durable Objects (SQLite-backed, WebSocket Hibernation API), D1, R2, Browser Run, cron triggers |
| Shared engine | `shared/`: a pure TypeScript bridge engine (dealing, auction, play, scoring, LIN) used by both the server and the browser |
| AI | Anthropic Claude API with structured outputs, for importing Word/PDF documents into BridgeHall |
| Quality | Vitest + Testing Library, Playwright (visual regression and WebKit smoke tests), oxlint, GitHub Actions |

## Architecture

```mermaid
flowchart LR
  B["Browser (React app)"] -- "HTTP /api/*" --> W["Worker: routing, auth, static assets"]
  B -- "WebSocket /ws" --> C
  B -- "WebSocket /ws/table/:id" --> T
  H["TKU BridgeHall (Vercel)"] -- "/api/* rewrite" --> W
  W --> C["Club Durable Object: accounts, lobby, table directory, history, handbook content"]
  W --> T["TableObject Durable Object, one per table: seats, auction, play, robots, chat"]
  C <-- "Durable Object RPC" --> T
  C <-- "RPC" --> E["EventObject, one per challenge or team match (behind a switch)"]
  C -- "outbox" --> D[("D1: history index replica")]
  W --> R[("R2: backups, files")]
  W -- "streamed response" --> A["Claude API"]
```

- Each club is one Durable Object and each table is its own `TableObject`. Actions inside one object run in order, so the game logic needs no locks.
- `ClubService` and `TableService` never touch Cloudflare APIs directly; they work through `Store` and `Connections` interfaces, so the whole server runs in Node under Vitest with an in-memory store.
- Details are in [`ARCHITECTURE.md`](ARCHITECTURE.md) (section 5.10 for the table split, section 4 for visibility rules, section 5.12 for D1).

## Engineering highlights

1. **One Durable Object per table.** The first version kept the whole club in one Durable Object, which handles one thing at a time. With many tables, every robot card queued behind every other table's bids, chat and lobby updates, and a single alarm could run thirty tables' robot work at once on the free plan's tight CPU budget. Tables moved into their own `TableObject` with their own alarm queue, and the club is only woken when something visible in the lobby changes, not for every card. Typed errors are wrapped so they survive RPC, existing tables are migrated on load, and a `TABLE_OBJECTS=off` switch can move tables back.
2. **The server decides who sees which cards.** All rules (turn order, legal calls, following suit) are checked on the server, and the browser only renders the `legalCalls` / `legalCards` it is sent. `worker/views.ts` builds a separate view for each viewer: a player sees their own hand and dummy after the opening lead, dummy also sees declarer's hand, and spectators see all four. Robots get the same restricted view, so they cannot peek.
3. **Robot changes are measured, not guessed.** An evaluation harness (`eval/`) plays one robot version against another on the same deals and reports IMPs per board with a 95% confidence interval, typically over 5,000 boards. In CI, a pull request that touches the robots or the engine plays a 200-board quick set against the base branch and fails if it is worse by more than two standard errors and 0.25 IMP per board; bidding and card-play question banks act as a ratchet that may not lose correct answers. Double-dummy analysis is used offline for measurement and in the browser for post-mortems; the live robot only uses what it can see. A separate tool replays members' own BBO records (LIN files) and compares each decision with TKB's.
4. **Working inside a 10 ms CPU budget.** The Workers free plan allows very little CPU per request, so the AI import endpoint passes Claude's streamed response straight through to the browser instead of parsing it, PDFs go through Anthropic's Files API instead of being base64-encoded in the Worker, and the history pages are answered from a D1 replica (kept in sync with an outbox) instead of waking the club's Durable Object.
5. **Safe delivery.** Every PR gets its own preview Worker with separate storage, there is a staging environment, and production deploys only after CI passes on `main`, followed by a smoke test. Data is backed up to R2 daily, and the security headers and CSP are generated from code and tested.

## Getting started

Requires Node.js 22.

```bash
npm install
cp .dev.vars.example .dev.vars   # local settings; every value may stay empty
npm run dev                      # http://localhost:5173 (frontend, Worker and Durable Objects together)
```

The first account registered locally becomes the admin. To try four players on one machine, use separate browser profiles or private windows, or seat three robots.

`.dev.vars.example` lists the optional local settings (no secrets are committed): `INVITE_CODE`, `EDGE_AUTH_SECRET`, `SEEN_SALT`, `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY` / `MAIL_FROM`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `VAPID_*`, `LINE_CHANNEL_ID` / `LINE_CHANNEL_SECRET` and `PLATFORM_OWNER`. Each feature stays off while its values are empty. The AI import also needs `ANTHROPIC_API_KEY`. Production secrets are set with `wrangler secret put` (see [`DEPLOY.md`](DEPLOY.md)).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with the Worker; local data lives in `.wrangler/` |
| `npm run build` | Type check, production build to `dist/`, static asset check |
| `npm run typecheck` | Type check only |
| `npm run lint` | oxlint |
| `npm test` | All Vitest tests (engine, server, components) |
| `npm run test:visual` | Playwright visual regression (baselines are made in Playwright's Linux container; see `playwright.config.ts`) |
| `npm run eval` | Robot evaluation: one robot version against another on the same deals |
| `npm run quiz` / `npm run quiz:play` | Bidding and card-play question banks |
| `npm run deploy` | Build and deploy to Cloudflare (normally done by CI) |

## Testing and CI

GitHub Actions ([`.github/workflows/`](.github/workflows)):

- **CI** on every push and PR: lint, type check, Vitest, production build.
- **Visual regression** in Playwright's container against committed screenshot baselines (desktop, tablet, phone, dark mode, several languages), plus WebKit smoke tests of the production build.
- **Robot evaluation gate** and **bidding / card-play question banks** on PRs, comparing the branch with the base branch.
- **Preview** deployments per PR, **staging**, and **deploy** to production after CI succeeds on `main`.

Tests live in `tests/`: `engine` (rules, scoring, LIN), `worker` (accounts, seating, visibility, permissions, history; Node with an in-memory store), `presentation` (components with Testing Library) and `visual` (Playwright).

## Project status

Live in production on the Cloudflare Workers free plan. Built in October and November 2026: about 320 commits, almost all merged through pull requests. The features marked as flagged above are implemented and tested but off by default until a club switches them on. The robot is rules-based; a stronger robot using server-side double-dummy analysis is deferred because it needs a paid plan.

## Documentation

Planning and design documents in `docs/` (and the design documents at the root) are written in Chinese, the working language of the project.

| Document | Contents |
| --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Folder structure, engine, server, protocol, visibility rules, storage, decision records |
| [`ROBOT.md`](ROBOT.md) | The robot's bidding systems, defence and evaluation results |
| [`eval/README.md`](eval/README.md) | The robot evaluation platform |
| [`DEPLOY.md`](DEPLOY.md) | Deployment, environments, secrets, backups |
| [`DESIGN.md`](DESIGN.md) | Design system |
| [`docs/PRD/`](docs/PRD/README.md), [`docs/ROADMAP.md`](docs/ROADMAP.md) | Product requirements, epics and roadmap |
| [`RULES.md`](RULES.md), [`CLAUDE.md`](CLAUDE.md) | Engineering conventions and notes for AI coding agents |

## How it's built

Built spec-first with AI coding agents (Claude Code); every change goes through review, tests and CI.

## Notes

The logo is original artwork and does not use any university crest or registered trademark. This project is not affiliated with Bridge Base Online; it only follows the look of its table.
