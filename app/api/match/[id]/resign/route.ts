import { NextResponse } from "next/server";
import { MatchError, resignMatch } from "../../../../server/matches.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const input = (await request.json()) as { token?: string };
    if (!input.token) {
      return NextResponse.json(
        { ok: false, message: "A seat token is required." },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, match: resignMatch(id, input.token) });
  } catch (error) {
    const status = error instanceof MatchError ? error.status : 500;
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Could not resign.",
      },
      { status }
    );
  }
}
