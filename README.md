# SORO

SORO is a traditional Lugbara board game implemented as a self-hosted Next.js
website. The current build is deliberately local multiplayer so one person can
play both seats while the rules are refined.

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

Open `http://localhost:3000`.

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

Before accepting public real-money matches, add persistent match/payment
records, authenticated player accounts, verified event reconciliation,
age/identity controls, dispute handling, and the provider-confirmed
disbursement endpoint and transaction-fee schedule. The public Silicon Pay
collection guide does not document the winner-payout endpoint, so the current
build does not invent one.
