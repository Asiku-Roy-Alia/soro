# SORO

SORO is a traditional Lugbara board game implemented as a self-hosted Next.js
website. The current build is deliberately local multiplayer so one person can
play both seats while the rules are refined.

## Game rules currently implemented

- The board has rows A–D and columns 1–8, with two beads in every hole.
- Player A is Black and owns A/B. Player B is White and owns C/D.
- White begins.
- Every run starts from a non-empty inner-row hole: B for Player A, C for
  Player B.
- The two players face each other, so each follows their own left:
  - Player A: B1 → B8 → A8 → A1 → B1.
  - Player B: C8 → C1 → D1 → D8 → C8.
- On each player's first run, an original pair splits to both adjacent holes;
  play continues by lifting the hole on that player's left.
- If a final bead lands with other beads, all beads in that hole are lifted and
  sowing continues.
- A run stops when its final bead lands in an empty hole.
- Stopping in an inner row captures both opposing holes in the same column.
  Stopping in an outer row does not capture.

The automated engine tests reproduce the three handwritten reference runs.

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
