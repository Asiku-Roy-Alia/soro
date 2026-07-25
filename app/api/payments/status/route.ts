import { NextResponse } from "next/server";
import { MatchError } from "../../../server/matches.ts";
import { reconcileBoundPayment } from "../../../server/payments.ts";
import { isMomoReference, MomoError } from "../../../server/mtn-momo.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      matchId?: string;
      token?: string;
      referenceId?: string;
    };
    if (
      !input.matchId ||
      !input.token ||
      !input.referenceId ||
      !isMomoReference(input.referenceId)
    ) {
      return NextResponse.json(
        { ok: false, message: "A valid seat and MTN reference are required." },
        { status: 400 }
      );
    }

    const payment = await reconcileBoundPayment(
      input.matchId,
      input.token,
      input.referenceId
    );
    return NextResponse.json({
      ok: true,
      live: true,
      provider: "MTN MoMo",
      status: payment.status,
      funded: payment.status === "SUCCESSFUL",
      reason:
        payment.status === "SUCCESSFUL"
          ? undefined
          : "Approve the request on the payer phone.",
    });
  } catch (error) {
    const status =
      error instanceof MatchError
        ? error.status
        : error instanceof MomoError && error.status >= 400 && error.status < 500
        ? error.status
        : 502;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "The MTN MoMo payment status could not be checked.",
      },
      { status }
    );
  }
}
