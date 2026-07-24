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

## Live Silicon Pay configuration

`.env.local` contains replaceable dummy values. Insert the merchant values
before requesting a live payment:

```env
SILICON_PAY_ENCRYPTION_KEY=your-encryption-key
SILICON_PAY_SECRET_KEY=your-secret-key
APP_URL=https://your-domain.example
PAYMENT_RECEIPT_EMAIL=payments@your-domain.example
```

The application sends real collection requests to
`https://silicon-pay.com/process_payments`, polls
`/transaction_status/{txRef}`, and validates callback `secure_hash` values.
There is no simulated-success fallback.

## Production work still required

Matches, seats and move history are now persisted, and a seat is only marked
funded after the server re-checks the reference with the provider — a client
cannot claim to have paid. Still outstanding before public real-money matches:
authenticated player accounts, webhook-driven reconciliation rather than
client-initiated confirmation, age and identity controls, dispute handling, and
the provider-confirmed disbursement endpoint and transaction-fee schedule. The
public Silicon Pay collection guide does not document the winner-payout
endpoint, so the current build does not invent one — the result is recorded,
but paying the winner out is still a manual step.
