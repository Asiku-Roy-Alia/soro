import { randomUUID } from "node:crypto";
import { database } from "./db.ts";
import {
  getMatch,
  markSeatPaidBySeat,
  MatchError,
  seatFor,
} from "./matches.ts";
import {
  getRequestToPay,
  momoCurrency,
  momoRequestAmount,
  requestToPay,
  type MomoTransaction,
} from "./mtn-momo.ts";
import type { Player } from "../game-engine.ts";

type PaymentRow = {
  reference_id: string;
  external_id: string;
  match_id: string;
  seat: string;
  amount: number;
  currency: string;
  provider_status: string;
  financial_transaction_id: string | null;
  created_at: number;
  updated_at: number;
};

export type SeatPayment = {
  referenceId: string;
  externalId: string;
  matchId: string;
  seat: Player;
  amount: number;
  currency: string;
  status: string;
  financialTransactionId: string | null;
};

const toPayment = (row: PaymentRow): SeatPayment => ({
  referenceId: row.reference_id,
  externalId: row.external_id,
  matchId: row.match_id,
  seat: row.seat as Player,
  amount: row.amount,
  currency: row.currency,
  status: row.provider_status,
  financialTransactionId: row.financial_transaction_id,
});

function activePayment(matchId: string, seat: Player): PaymentRow | undefined {
  return database()
    .prepare(
      `SELECT * FROM payments
       WHERE match_id = ? AND seat = ?
         AND provider_status IN ('CREATED', 'PENDING', 'SUCCESSFUL')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(matchId, seat) as PaymentRow | undefined;
}

function paymentByReference(referenceId: string): PaymentRow {
  const row = database()
    .prepare("SELECT * FROM payments WHERE reference_id = ?")
    .get(referenceId) as PaymentRow | undefined;
  if (!row) throw new MatchError("That payment reference does not exist.", 404);
  return row;
}

function updateStatus(referenceId: string, transaction: MomoTransaction) {
  database()
    .prepare(
      `UPDATE payments
       SET provider_status = ?, financial_transaction_id = ?, updated_at = ?
       WHERE reference_id = ?`
    )
    .run(
      transaction.status,
      transaction.financialTransactionId ?? null,
      Date.now(),
      referenceId
    );
}

function verifyProviderDetails(row: PaymentRow, transaction: MomoTransaction) {
  const sameAmount =
    transaction.amount !== undefined &&
    Number(transaction.amount) === row.amount;
  const sameCurrency =
    transaction.currency?.toUpperCase() === row.currency.toUpperCase();
  const sameExternalId = transaction.externalId === row.external_id;

  if (!sameAmount || !sameCurrency || !sameExternalId) {
    database()
      .prepare(
        `UPDATE payments
         SET provider_status = 'DETAIL_MISMATCH', updated_at = ?
         WHERE reference_id = ?`
      )
      .run(Date.now(), row.reference_id);
    throw new MatchError(
      "MTN confirmed a transaction whose amount or identity does not match this seat.",
      409
    );
  }
}

async function reconcile(row: PaymentRow): Promise<SeatPayment> {
  const transaction = await getRequestToPay(row.reference_id);
  verifyProviderDetails(row, transaction);
  updateStatus(row.reference_id, transaction);

  if (transaction.status === "SUCCESSFUL") {
    markSeatPaidBySeat(row.match_id, row.seat as Player);
  }

  return {
    ...toPayment(row),
    status: transaction.status,
    financialTransactionId: transaction.financialTransactionId ?? null,
  };
}

export function beginSeatPayment(
  matchId: string,
  token: string,
  amount: number
): { payment: SeatPayment; created: boolean } {
  const seat = seatFor(matchId, token);
  const match = getMatch(matchId);
  const publicSeat = match.seats.find((candidate) => candidate.seat === seat);

  if (match.stake <= 0 || amount !== match.stake) {
    throw new MatchError("The payment amount does not match this match.", 400);
  }
  if (publicSeat?.paid) {
    throw new MatchError("This seat is already funded.", 409);
  }

  let existing = activePayment(matchId, seat);
  if (
    existing?.provider_status === "CREATED" &&
    Date.now() - existing.created_at > 60_000
  ) {
    database()
      .prepare(
        `UPDATE payments SET provider_status = 'ABANDONED', updated_at = ?
         WHERE reference_id = ?`
      )
      .run(Date.now(), existing.reference_id);
    existing = undefined;
  }
  if (existing) return { payment: toPayment(existing), created: false };

  const referenceId = randomUUID();
  const externalId = `SORO${Date.now()}${randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)}`;
  const currency = momoCurrency();
  const providerAmount = momoRequestAmount(amount);
  const now = Date.now();

  try {
    database()
      .prepare(
        `INSERT INTO payments
          (reference_id, external_id, match_id, seat, amount, currency,
           provider_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'CREATED', ?, ?)`
      )
      .run(
        referenceId,
        externalId,
        matchId,
        seat,
        providerAmount,
        currency,
        now,
        now
      );
  } catch {
    const concurrent = activePayment(matchId, seat);
    if (concurrent) {
      return { payment: toPayment(concurrent), created: false };
    }
    throw new MatchError("The payment could not be recorded.", 500);
  }

  return {
    payment: {
      referenceId,
      externalId,
      matchId,
      seat,
      amount: providerAmount,
      currency,
      status: "CREATED",
      financialTransactionId: null,
    },
    created: true,
  };
}

export async function sendSeatPayment(
  payment: SeatPayment,
  phone: string
): Promise<SeatPayment> {
  try {
    await requestToPay({
      referenceId: payment.referenceId,
      externalId: payment.externalId,
      amount: payment.amount,
      currency: payment.currency,
      phone,
    });
    database()
      .prepare(
        `UPDATE payments SET provider_status = 'PENDING', updated_at = ?
         WHERE reference_id = ?`
      )
      .run(Date.now(), payment.referenceId);
    return { ...payment, status: "PENDING" };
  } catch (error) {
    database()
      .prepare(
        `UPDATE payments SET provider_status = 'REQUEST_FAILED', updated_at = ?
         WHERE reference_id = ?`
      )
      .run(Date.now(), payment.referenceId);
    throw error;
  }
}

export async function reconcileBoundPayment(
  matchId: string,
  token: string,
  referenceId: string
): Promise<SeatPayment> {
  const seat = seatFor(matchId, token);
  const row = paymentByReference(referenceId);
  if (row.match_id !== matchId || row.seat !== seat) {
    throw new MatchError("That payment does not belong to this seat.", 403);
  }
  return reconcile(row);
}

export async function reconcilePaymentByReference(
  referenceId: string
): Promise<SeatPayment> {
  return reconcile(paymentByReference(referenceId));
}
