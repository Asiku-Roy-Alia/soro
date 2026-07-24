import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { txRef?: string };
    if (!input.txRef || !/^SORO-[A-Za-z0-9-]+$/.test(input.txRef)) {
      return NextResponse.json(
        { ok: false, message: "A valid SORO transaction reference is required." },
        { status: 400 }
      );
    }

    const encryptionKey = process.env.SILICON_PAY_ENCRYPTION_KEY;
    if (!encryptionKey) {
      return NextResponse.json(
        { ok: false, message: "The live Silicon Pay key is not configured." },
        { status: 503 }
      );
    }

    const statusBase =
      process.env.SILICON_PAY_STATUS_ENDPOINT ||
      "https://silicon-pay.com/transaction_status";
    const providerResponse = await fetch(
      `${statusBase.replace(/\/$/, "")}/${encodeURIComponent(input.txRef)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ encryption_key: encryptionKey }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const body = await providerResponse.text();
    let providerData: Record<string, unknown>;
    try {
      providerData = JSON.parse(body) as Record<string, unknown>;
    } catch {
      providerData = { status: "UNKNOWN", message: body };
    }

    return NextResponse.json(
      { ok: providerResponse.ok, live: true, ...providerData },
      { status: providerResponse.ok ? 200 : 502 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "The live transaction status could not be checked." },
      { status: 502 }
    );
  }
}
