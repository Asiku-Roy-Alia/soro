import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);

  if (!payload) {
    return NextResponse.json({ received: false }, { status: 400 });
  }

  // A production deployment must verify the provider's secure_hash before
  // changing match or payout state. The public guide requires this check, but
  // live settlement remains disabled until merchant-specific webhook fields
  // and a payout endpoint are confirmed by Silicon Pay.
  return NextResponse.json({ received: true, settlement: "pending-verification" });
}
