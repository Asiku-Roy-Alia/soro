import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scratch = mkdtempSync(join(tmpdir(), "soro-momo-test-"));
process.env.SORO_DB_PATH = join(scratch, "test.db");
process.env.MOMO_API_BASE_URL = "https://sandbox.momodeveloper.mtn.com";
process.env.MOMO_TARGET_ENVIRONMENT = "sandbox";
process.env.MOMO_CURRENCY = "EUR";
process.env.MOMO_COLLECTION_SUBSCRIPTION_KEY = "collection-key";
process.env.MOMO_API_USER = "00000000-0000-4000-8000-000000000001";
process.env.MOMO_API_KEY = "api-secret";
process.env.APP_URL = "https://soro.example.com";

const {
  clearMomoTokenCacheForTests,
  getRequestToPay,
  requestToPay,
} = await import("../app/server/mtn-momo.ts");
const { beginSeatPayment, reconcileBoundPayment } = await import(
  "../app/server/payments.ts"
);
const { createMatch, joinMatch, MatchError } = await import(
  "../app/server/matches.ts"
);
const { closeDatabase } = await import("../app/server/db.ts");

const originalFetch = globalThis.fetch;

process.on("exit", () => {
  globalThis.fetch = originalFetch;
  try {
    closeDatabase();
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    // A locked temporary SQLite file should not fail the test run.
  }
});

test("MTN Collections authenticates, requests payment, and reuses the token", async () => {
  clearMomoTokenCacheForTests();
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const referenceId = "11111111-1111-4111-8111-111111111111";

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/collection/token/")) {
      return Response.json({
        access_token: "sandbox-access-token",
        token_type: "access_token",
        expires_in: 3600,
      });
    }
    if (init?.method === "POST") return new Response(null, { status: 202 });
    return Response.json({
      amount: "500",
      currency: "EUR",
      externalId: "SORO123",
      financialTransactionId: "987654321",
      status: "SUCCESSFUL",
    });
  };

  await requestToPay({
    referenceId,
    externalId: "SORO123",
    amount: 500,
    currency: "EUR",
    phone: "256772123456",
  });
  const transaction = await getRequestToPay(referenceId);

  assert.equal(calls.length, 3, "one token, one request, and one status call");
  assert.equal(
    calls[0].init?.headers &&
      new Headers(calls[0].init.headers).get("Ocp-Apim-Subscription-Key"),
    "collection-key"
  );
  const requestHeaders = new Headers(calls[1].init?.headers);
  assert.equal(requestHeaders.get("Authorization"), "Bearer sandbox-access-token");
  assert.equal(requestHeaders.get("X-Target-Environment"), "sandbox");
  assert.equal(
    requestHeaders.get("X-Callback-Url"),
    "https://soro.example.com/api/payments/webhook"
  );
  assert.equal(requestHeaders.get("X-Reference-Id"), referenceId);

  const body = JSON.parse(String(calls[1].init?.body)) as {
    amount: string;
    currency: string;
    externalId: string;
    payer: { partyIdType: string; partyId: string };
  };
  assert.deepEqual(body.payer, {
    partyIdType: "MSISDN",
    partyId: "256772123456",
  });
  assert.equal(body.amount, "500");
  assert.equal(body.currency, "EUR");
  assert.equal(body.externalId, "SORO123");
  assert.equal(transaction.status, "SUCCESSFUL");
  assert.equal(transaction.financialTransactionId, "987654321");
});

test("a payment reference is bound to exactly one match seat", async () => {
  const created = createMatch("Host", 500);
  const joined = joinMatch(created.match.code, "Guest");
  const first = beginSeatPayment(created.match.id, created.token, 500);
  const duplicate = beginSeatPayment(created.match.id, created.token, 500);

  assert.equal(first.created, true);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.payment.referenceId, first.payment.referenceId);

  await assert.rejects(
    () =>
      reconcileBoundPayment(
        created.match.id,
        joined.token,
        first.payment.referenceId
      ),
    (error: unknown) =>
      error instanceof MatchError &&
      error.status === 403 &&
      /does not belong/i.test(error.message)
  );
});
