import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { txRef?: string };
    if (!input.txRef || !/^SENTE-[A-Za-z0-9-]+$/.test(input.txRef)) {
      return NextResponse.json(
        { ok: false, message: "A valid match transaction reference is required." },
        { status: 400 }
      );
    }

    const liveMode = process.env.PAYMENTS_MODE === "live";
    const encryptionKey = process.env.SILICON_PAY_ENCRYPTION_KEY;

    if (!liveMode || !encryptionKey) {
      return NextResponse.json({
        ok: true,
        mode: "demo",
        status: "SUCCESSFUL",
        amount: "500",
        currency: "UGX",
      });
    }

    const providerResponse = await fetch(
      `https://silicon-pay.com/transaction_status/${encodeURIComponent(
        input.txRef
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ encryption_key: encryptionKey }),
      }
    );
    const providerData = await providerResponse.json();

    return NextResponse.json(
      { ok: providerResponse.ok, mode: "live", ...providerData },
      { status: providerResponse.ok ? 200 : 502 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "Transaction status could not be checked." },
      { status: 500 }
    );
  }
}
