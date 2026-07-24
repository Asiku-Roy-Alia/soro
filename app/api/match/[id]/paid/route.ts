import { NextResponse } from "next/server";
import { MatchError, markSeatPaid } from "../../../../server/matches.ts";
import { checkTransaction, isValidReference } from "../../../../server/silicon-pay.ts";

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
    const input = (await request.json()) as { token?: string; txRef?: string };

    if (!input.token || !input.txRef || !isValidReference(input.txRef)) {
      return NextResponse.json(
        { ok: false, message: "A seat token and a valid reference are required." },
        { status: 400 }
      );
    }

    const transaction = await checkTransaction(input.txRef);
    if (transaction.status !== "SUCCESSFUL") {
      return NextResponse.json(
        {
          ok: false,
          message:
            transaction.message ||
            `The provider reports this payment as ${transaction.status}.`,
        },
        { status: 402 }
      );
    }

    return NextResponse.json({ ok: true, match: markSeatPaid(id, input.token) });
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
