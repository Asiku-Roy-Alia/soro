import { NextResponse } from "next/server";

const PAYMENT_ENDPOINT = "https://silicon-pay.com/process_payments";

function makeReference(seat: number) {
  return `SENTE-${Date.now()}-${seat}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      amount?: number;
      currency?: string;
      phone?: string;
      seat?: number;
    };

    if (
      input.amount !== 500 ||
      input.currency !== "UGX" ||
      !input.phone ||
      !/^256\d{9}$/.test(input.phone)
    ) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "A 500 UGX stake and a valid Ugandan mobile number are required.",
        },
        { status: 400 }
      );
    }

    const txRef = makeReference(input.seat || 1);
    const liveMode = process.env.PAYMENTS_MODE === "live";
    const encryptionKey = process.env.SILICON_PAY_ENCRYPTION_KEY;

    if (!liveMode || !encryptionKey) {
      return NextResponse.json({
        ok: true,
        mode: "demo",
        status: "SUCCESSFUL",
        txRef,
        message: "Demo collection approved. No funds were moved.",
      });
    }

    const appUrl = process.env.APP_URL;
    if (!appUrl) {
      return NextResponse.json(
        {
          ok: false,
          message: "APP_URL is required before live payments can be enabled.",
        },
        { status: 503 }
      );
    }

    const providerResponse = await fetch(PAYMENT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        req: "mobile_money",
        currency: "UGX",
        phone: input.phone,
        encryption_key: encryptionKey,
        amount: 500,
        emailAddress: process.env.PAYMENT_RECEIPT_EMAIL || "payments@example.com",
        call_back: `${appUrl.replace(/\/$/, "")}/api/payments/webhook`,
        txRef,
      }),
    });

    const providerData = (await providerResponse.json()) as {
      status?: string;
      message?: string;
    };

    if (!providerResponse.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: providerData.message || "The provider rejected the request.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: providerData.status?.toLowerCase() === "successful",
      mode: "live",
      status: providerData.status,
      message: providerData.message,
      txRef,
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "The payment request could not be processed." },
      { status: 500 }
    );
  }
}
