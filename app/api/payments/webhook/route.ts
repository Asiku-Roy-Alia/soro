import { NextResponse } from "next/server";
import { MatchError } from "../../../server/matches.ts";
import { reconcilePaymentByReference } from "../../../server/payments.ts";
import { isMomoReference } from "../../../server/mtn-momo.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function receive(request: Request) {
  const payload = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  const referenceId = String(
    payload?.referenceId || payload?.reference_id || ""
  );
  if (!isMomoReference(referenceId)) {
    return NextResponse.json(
      { received: false, verified: false },
      { status: 400 }
    );
  }

  try {
    // MTN callbacks are not trusted on their own. Re-fetch the transaction from
    // MTN and verify its amount, currency and external ID before funding a seat.
    const payment = await reconcilePaymentByReference(referenceId);
    return NextResponse.json({
      received: true,
      verified: true,
      status: payment.status,
    });
  } catch (error) {
    return NextResponse.json(
      {
        received: false,
        verified: false,
        message: error instanceof Error ? error.message : "Reconciliation failed.",
      },
      { status: error instanceof MatchError ? error.status : 502 }
    );
  }
}

export const POST = receive;
export const PUT = receive;
