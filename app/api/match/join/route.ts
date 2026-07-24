import { NextResponse } from "next/server";
import { MatchError, joinMatch } from "../../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { code?: string; name?: string };
    if (!input.code) {
      return NextResponse.json(
        { ok: false, message: "Enter the match code." },
        { status: 400 }
      );
    }
    const joined = joinMatch(input.code, (input.name || "Player").trim());
    return NextResponse.json({
      ok: true,
      match: joined.match,
      token: joined.token,
      seat: joined.seat,
    });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "Could not join the match.",
      },
      { status }
    );
  }
}
