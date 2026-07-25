import { NextResponse } from "next/server";
import { MatchError } from "../../../../server/matches.ts";
import { reconcileBoundPayment } from "../../../../server/payments.ts";
import { isMomoReference } from "../../../../server/mtn-momo.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mark a seat funded. The client sends the reference it collected against, but
 * the confirmation is fetched from the provider here — the client's opinion of
 * whether it paid is never sufficient.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const input = (await request.json()) as {
      token?: string;
      referenceId?: string;
    };

    if (
      !input.token ||
      !input.referenceId ||
      !isMomoReference(input.referenceId)
    ) {
      return NextResponse.json(
        { ok: false, message: "A seat token and a valid reference are required." },
        { status: 400 }
      );
    }

    const payment = await reconcileBoundPayment(
      id,
      input.token,
      input.referenceId
    );
    if (payment.status !== "SUCCESSFUL") {
      return NextResponse.json(
        {
          ok: false,
          message:
            `MTN MoMo reports this payment as ${payment.status}.`,
        },
        { status: 402 }
      );
    }

    return NextResponse.json({ ok: true, funded: true });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Could not record the payment.",
      },
      { status }
    );
  }
}
