import { NextResponse } from "next/server";
import { MatchError, submitMove, touchSeat } from "../../../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const input = (await request.json()) as { token?: string; from?: string };
    if (!input.token || !input.from) {
      return NextResponse.json(
        { ok: false, message: "A seat token and a hole are required." },
        { status: 400 }
      );
    }
    touchSeat(id, input.token);
    const match = submitMove(id, input.token, input.from);
    return NextResponse.json({ ok: true, match });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "The move was rejected.",
      },
      { status }
    );
  }
}
