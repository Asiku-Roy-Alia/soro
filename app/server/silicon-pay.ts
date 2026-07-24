/**
 * Shared Silicon Pay transaction lookup.
 *
 * Both the status endpoint the client polls and the seat-funding endpoint use
 * this. The seat is only ever marked paid after the provider confirms the
 * reference from the server, so a client cannot claim to have paid.
 */

export type TransactionStatus = {
  ok: boolean;
  status: string;
  message?: string;
  raw: Record<string, unknown>;
};

export const isValidReference = (txRef: string) =>
  /^SORO-[A-Za-z0-9-]+$/.test(txRef);

export async function checkTransaction(
  txRef: string
): Promise<TransactionStatus> {
  const encryptionKey = process.env.SILICON_PAY_ENCRYPTION_KEY;
  if (!encryptionKey) {
    return {
      ok: false,
      status: "UNCONFIGURED",
      message: "The live Silicon Pay key is not configured.",
      raw: {},
    };
  }

  const statusBase =
    process.env.SILICON_PAY_STATUS_ENDPOINT ||
    "https://silicon-pay.com/transaction_status";

  const response = await fetch(
    `${statusBase.replace(/\/$/, "")}/${encodeURIComponent(txRef)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ encryption_key: encryptionKey }),
      signal: AbortSignal.timeout(20_000),
    }
  );

  const body = await response.text();
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(body) as Record<string, unknown>;
  } catch {
    raw = { status: "UNKNOWN", message: body };
  }

  return {
    ok: response.ok,
    status: String(raw.status ?? "UNKNOWN").toUpperCase(),
    message: typeof raw.message === "string" ? raw.message : undefined,
    raw,
  };
}
