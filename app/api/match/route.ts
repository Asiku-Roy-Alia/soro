import { NextResponse } from "next/server";
import { MatchError, createMatch } from "../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { name?: string; stake?: number };
    const stake = input.stake === 500 ? 500 : 0;
    const created = createMatch((input.name || "Player").trim(), stake);
    return NextResponse.json({
      ok: true,
      match: created.match,
      token: created.token,
      seat: created.seat,
    });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Could not create the match.",
      },
      { status }
    );
  }
}
