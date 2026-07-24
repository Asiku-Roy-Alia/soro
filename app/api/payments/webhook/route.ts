import {
  createCipheriv,
  timingSafeEqual,
} from "node:crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function siliconPayHash(reference: string, secret: string) {
  const key = Buffer.alloc(32);
  Buffer.from(secret).copy(key, 0, 0, 32);
  const cipher = createCipheriv("aes-256-ecb", key, null);
  cipher.setAutoPadding(true);
  return Buffer.concat([
    cipher.update(reference, "utf8"),
    cipher.final(),
  ]).toString("base64");
}

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  const secret = process.env.SILICON_PAY_SECRET_KEY;

  if (!payload || !secret) {
    return NextResponse.json(
      { received: false, verified: false },
      { status: 400 }
    );
  }

  const reference = String(
    payload.txRef ||
      payload.reference ||
      payload.transaction_reference ||
      ""
  );
  const secureHash = String(payload.secure_hash || "");

  if (!reference || !secureHash) {
    return NextResponse.json(
      { received: false, verified: false },
      { status: 400 }
    );
  }

  const expected = Buffer.from(siliconPayHash(reference, secret));
  const supplied = Buffer.from(secureHash);
  const verified =
    expected.length === supplied.length && timingSafeEqual(expected, supplied);

  if (!verified) {
    return NextResponse.json(
      { received: false, verified: false },
      { status: 401 }
    );
  }

  // A database-backed production host should persist this verified event and
  // reconcile it with the status endpoint before unlocking a paid match.
  return NextResponse.json({ received: true, verified: true });
}
