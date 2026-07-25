# SORO

SORO is a traditional Lugbara board game implemented as a self-hosted Next.js
website.

## Ways to play

- **Online against another person.** One player opens a match and gets a
  six-character code and a share link; the other joins from their own device.
  The server owns the board — clients send only the hole they lifted, and every
  rule check, the resulting position and the capture count are computed
  server-side, so a match cannot be won by a doctored client. Moves travel over
  server-sent events, and an opponent's run is replayed bead by bead on your
  board exactly as your own is. A reload rejoins the same seat.
- **Against the computer**, at four strengths (see below).
- **Hotseat**, both sides on one screen, for teaching the game or checking a
  rule by hand.

## The computer opponents

The engine is negamax with alpha-beta, iterative deepening, a transposition
table, killer moves and capture-ordered children. It runs in a Web Worker, so
even the longest think never freezes the board. The evaluation is
material-dominant with positional terms for the capture gate: a loaded
inner-row hole is a door the opponent can come through, and emptying it seals
the column behind.

| Level | Reach from the opening | Character |
| --- | --- | --- |
| Novice | plays at random | misses most captures |
| Casual | depth 3 | takes what is offered, overlooks replies |
| Strong | depth 8 in ~25ms | defends its inner row |
| Master | depth 14, ~1.9M nodes in 3s | searches for a forced win |

Measured over colour-balanced self-play: Casual beats Novice 83%, Strong beats
both 100%, and Master beats Strong 100%.

## Game rules currently implemented

- The board has rows A–D and columns 1–8, with two beads in every hole.
- Player A is Black and owns A/B. Player B is White and owns C/D.
- White begins.
- Each player's first run starts from their inner row: B for Player A, C for
  Player B. On later turns, they may start from either owned row.
- A one-bead hole cannot be selected while any of that player's holes contains
  two or more beads. Singles become playable when no multi-bead hole remains.
- The two players face each other, so each follows their own left:
  - Player A: B1 → B8 → A8 → A1 → B1.
  - Player B: C8 → C1 → D1 → D8 → C8.
- On each player's first run, an original pair splits to both adjacent holes;
  play continues by lifting the hole on that player's left.
- If a final bead lands with other beads, all beads in that hole are lifted and
  sowing continues.
- A run stops when its final bead lands in an empty hole.
- Stopping in an inner row can capture both opposing holes in the same column,
  but only when the opponent's inner hole in that column contains beads. If
  that inner hole is empty, neither opposing hole is captured.
- Stopping in an outer row does not capture.
- The game ends only when a player has no beads left in either owned row or
  resigns.

The automated engine tests reproduce the three handwritten reference runs and
cover later-row starts, locked singles, the capture gate, and elimination.

## Interface

- **Move preview** — hovering or tab-focusing a playable hole draws the whole
  run before it is committed: the route it sows, a gold ring on the hole where
  it ends, and red rings on anything it would capture. The side panel spells the
  same thing out in words. Toggle it off from the top bar to play blind.
- **Sowing plays out in real time.** A bead travels from the hand to each hole,
  the route left behind fades from the oldest hole to the newest, and captured
  beads fly into the winner's basket. Pace is switchable between Natural and
  Quick, and the whole sequence is skipped for
  `prefers-reduced-motion` users.
- **Baskets** sit either side of the board and fill from the bottom, so the
  material gap is legible without reading a number.
- **Beads in play** in the side panel is the running material balance — the
  equivalent of a chess evaluation bar.
- **Undo** steps back through the last 30 moves, which is the fastest way to
  re-run a position while checking rules.
- **Day/night table** follows the operating system by default; an explicit
  choice is remembered. Rows carry direction arrows (A ←, B →, C ←, D →) so each
  player's route is readable from the board itself.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. To try online play on one machine, open the share
link in a second tab — the seat is held in `sessionStorage`, so each tab keeps
its own side.

### Requirements

Node 22.5 or newer (24 recommended). Match state is stored in SQLite through
Node's built-in `node:sqlite` driver, so there is no native build step and
nothing extra to install. The database file defaults to `./data/soro.db`; set
`SORO_DB_PATH` to put it somewhere durable.

For a production-like local run:

```bash
npm run build
npm start
```

## MTN MoMo Collections configuration

The payment adapter supports both MTN's sandbox and the Uganda production
environment. Start with the sandbox values:

```env
MOMO_API_BASE_URL=https://sandbox.momodeveloper.mtn.com
MOMO_TARGET_ENVIRONMENT=sandbox
MOMO_CURRENCY=EUR
MOMO_SANDBOX_AMOUNT=1000
MOMO_COLLECTION_SUBSCRIPTION_KEY=your-collections-primary-key
MOMO_API_USER=your-sandbox-api-user-uuid
MOMO_API_KEY=your-sandbox-api-key
APP_URL=https://soro.tavekconsults.com
```

MTN's sandbox requires `EUR` and uses scenario amounts; `1000` represents a
successful test. No real 1,000 EUR charge occurs. The product UI still
represents the business stake as 500 UGX. After MTN approves the business for
production, remove `MOMO_SANDBOX_AMOUNT`, replace the credentials and use:

```env
MOMO_API_BASE_URL=https://proxy.momoapi.mtn.com
MOMO_TARGET_ENVIRONMENT=mtnuganda
MOMO_CURRENCY=UGX
```

Every request-to-pay reference is recorded against one match and one seat.
Callbacks are never trusted by themselves: the server fetches the transaction
from MTN and verifies its amount, currency and external ID before funding the
seat. The browser also polls MTN status through the server, so a missed callback
does not strand a successful payment.

## Namecheap shared-hosting deployment

The app is a Node service, not a static website. It uses a Next.js standalone
build so it can run through cPanel's **Setup Node.js App** feature.

1. In cPanel, open **Domains**, create `soro.tavekconsults.com`, deselect
   **Share document root**, and give it its own folder.
2. Open **Setup Node.js App** and create a production app:
   - Node.js version: 24
   - Application URL: `https://soro.tavekconsults.com`
   - Application root: a private folder such as `soro-app`
   - Startup file: `server.js`
3. Locally run `npm run package:namecheap`. Upload the contents of
   `release/namecheap` into the application root. The `public` and
   `.next/static` folders must be included.
4. Click **Run NPM Install** in cPanel. Do not upload a `node_modules` folder:
   CloudLinux creates it as a symlink to the application's virtual environment.
5. Add every variable from `.env.example` in the Node app settings. Use an
   absolute database path outside the uploaded app folder, for example
   `/home/CPANEL_USERNAME/soro-data/soro.db`.
6. Start or restart the Node app. In **Namecheap SSL**, confirm that the
   subdomain has a valid certificate and HTTPS redirect.

The release folder is intentionally ignored by Git. Keep `.env.local`, API
keys, the SQLite database and cPanel credentials out of uploads and source
control.

## Production work still required

Matches, seats, move history and payment attempts are persisted, and a seat is
only funded after server-to-server MTN reconciliation. Still outstanding before
public real-money matches: authenticated player accounts, age and identity
controls, Uganda legal/regulatory approval for staked play, dispute and refund
handling, accounting reconciliation, and an approved winner-disbursement flow.
Collections only receives the stakes; it does not pay the winner automatically.
