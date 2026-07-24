import { NextResponse } from "next/server";

export const runtime = "nodejs";

const DEFAULT_PAYMENT_ENDPOINT = "https://silicon-pay.com/process_payments";

function makeReference(seat: number) {
  return `SORO-${Date.now()}-${seat}-${crypto.randomUUID().slice(0, 8)}`;
}

async function readProviderResponse(response: Response) {
  const body = await response.text();
  try {
    return JSON.parse(body) as { status?: string; message?: string };
  } catch {
    return { status: response.ok ? "UNKNOWN" : "FAILED", message: body };
  }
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

    const encryptionKey = process.env.SILICON_PAY_ENCRYPTION_KEY;
    const appUrl = process.env.APP_URL;

    if (!encryptionKey || !appUrl) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "The live Silicon Pay key and public callback URL are not configured.",
        },
        { status: 503 }
      );
    }

    const txRef = makeReference(input.seat || 1);
    const providerResponse = await fetch(
      process.env.SILICON_PAY_COLLECTION_ENDPOINT || DEFAULT_PAYMENT_ENDPOINT,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          req: "mobile_money",
          currency: "UGX",
          phone: input.phone,
          encryption_key: encryptionKey,
          amount: 500,
          emailAddress:
            process.env.PAYMENT_RECEIPT_EMAIL || "payments@example.com",
          call_back: `${appUrl.replace(/\/$/, "")}/api/payments/webhook`,
          txRef,
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );

    const providerData = await readProviderResponse(providerResponse);
    const accepted =
      providerResponse.ok &&
      providerData.status?.toLowerCase() === "successful";

    return NextResponse.json(
      {
        ok: accepted,
        live: true,
        status: providerData.status,
        message:
          providerData.message ||
          (accepted
            ? "Payment prompt sent to the customer."
            : "The provider did not accept the collection."),
        txRef,
      },
      { status: accepted ? 200 : 502 }
    );
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json(
      {
        ok: false,
        message: timedOut
          ? "Silicon Pay did not respond in time."
          : "The live payment request could not be processed.",
      },
      { status: 502 }
    );
  }
}
