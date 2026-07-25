import { NextResponse } from "next/server";
import { MatchError } from "../../../server/matches.ts";
import {
  beginSeatPayment,
  sendSeatPayment,
} from "../../../server/payments.ts";
import { MomoError } from "../../../server/mtn-momo.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      amount?: number;
      currency?: string;
      phone?: string;
      matchId?: string;
      token?: string;
    };

    if (
      input.amount !== 500 ||
      input.currency !== "UGX" ||
      !input.phone ||
      !/^(?:256\d{9}|467331234\d{2})$/.test(input.phone) ||
      !input.matchId ||
      !input.token
    ) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "A valid match seat, 500 UGX stake and MTN mobile number are required.",
        },
        { status: 400 }
      );
    }

    const started = beginSeatPayment(
      input.matchId,
      input.token,
      input.amount
    );
    const payment = started.created
      ? await sendSeatPayment(started.payment, input.phone)
      : started.payment;

    return NextResponse.json(
      {
        ok: true,
        live: true,
        provider: "MTN MoMo",
        status: payment.status,
        message:
          payment.status === "PENDING"
            ? "Payment prompt sent. Approve it on the MTN MoMo phone."
            : "This seat already has a payment in progress.",
        referenceId: payment.referenceId,
      },
      { status: 200 }
    );
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    const status =
      error instanceof MatchError
        ? error.status
        : error instanceof MomoError && error.status >= 400 && error.status < 500
        ? error.status
        : 502;
    return NextResponse.json(
      {
        ok: false,
        message: timedOut
          ? "MTN MoMo did not respond in time."
          : error instanceof Error
          ? error.message
          : "The MTN MoMo payment request could not be processed.",
      },
      { status }
    );
  }
}
