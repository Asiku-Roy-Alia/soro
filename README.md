# Sente

Sente is a playable, omweso-inspired sowing game with a safe Silicon Pay
mobile-money integration demo.

## What is included

- Four rows of eight pits, with two seeds per pit at the opening.
- Ivory opens from the inner row, then players sow left and relay from an
  occupied landing pit.
- Landing alone captures both opposing pits in the same column.
- Local two-player and capture-seeking AI play.
- Free play and a 500 UGX per-seat paid-match demonstration.
- Server-only Silicon Pay collection and transaction-status adapters.

## Run locally

```bash
npm install
npm run dev
```

The default payment mode is `demo`; it never moves funds. Copy `.env.example`
to `.env.local` only when configuring a merchant environment.

## Payment safety and production activation

The public Silicon Pay guide documents:

- `POST https://silicon-pay.com/process_payments` for mobile-money collection.
- `POST https://silicon-pay.com/transaction_status/{txRef}` before granting
  value.
- A `secure_hash` check for callbacks.

This project keeps credentials on the server and accepts only the fixed
500 UGX game stake. Live mode also requires `APP_URL` for callbacks.

Real-money play remains intentionally incomplete: do not enable it until
Silicon Pay confirms the merchant-specific callback fields, a documented
payout/disbursement endpoint, transaction charges, and the operator completes
all applicable gaming, payments, KYC/AML, age-gating, and consumer-protection
requirements. The current webhook acknowledges delivery but does not settle a
match or release a prize.
