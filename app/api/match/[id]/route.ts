import { NextResponse } from "next/server";
import { MatchError, getMatch, touchSeat } from "../../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const token = new URL(request.url).searchParams.get("token");
    if (token) touchSeat(id, token);
    return NextResponse.json({ ok: true, match: getMatch(id) });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Match unavailable.",
      },
      { status }
    );
  }
}
