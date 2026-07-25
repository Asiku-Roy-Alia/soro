/**
 * Minimal MTN MoMo Collections client.
 *
 * Credentials never leave the server. The same adapter works in the sandbox
 * and in production; only the environment variables change.
 */

export type MomoTransaction = {
  amount?: string;
  currency?: string;
  externalId?: string;
  financialTransactionId?: string;
  payer?: {
    partyIdType?: string;
    partyId?: string;
  };
  payerMessage?: string;
  payeeNote?: string;
  status: string;
  reason?: string;
};

export class MomoError extends Error {
  readonly status: number;
  readonly providerCode?: string;

  constructor(message: string, status = 502, providerCode?: string) {
    super(message);
    this.name = "MomoError";
    this.status = status;
    this.providerCode = providerCode;
  }
}

type TokenCache = {
  cacheKey: string;
  accessToken: string;
  expiresAt: number;
};

type MomoGlobals = typeof globalThis & { __momoToken?: TokenCache };

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new MomoError(`MTN MoMo is not configured: ${name} is missing.`, 503);
  }
  return value;
}

function baseUrl(): string {
  const configured = process.env.MOMO_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return targetEnvironment() === "sandbox"
    ? "https://sandbox.momodeveloper.mtn.com"
    : "https://proxy.momoapi.mtn.com";
}

export function targetEnvironment(): string {
  return process.env.MOMO_TARGET_ENVIRONMENT?.trim() || "sandbox";
}

export function momoCurrency(): string {
  return (
    process.env.MOMO_CURRENCY?.trim().toUpperCase() ||
    (targetEnvironment() === "sandbox" ? "EUR" : "UGX")
  );
}

export function momoRequestAmount(businessAmount: number): number {
  if (targetEnvironment() !== "sandbox") return businessAmount;
  const configured = Number(process.env.MOMO_SANDBOX_AMOUNT || businessAmount);
  return Number.isFinite(configured) && configured > 0
    ? Math.round(configured)
    : businessAmount;
}

function callbackUrl(): string {
  const appUrl = required("APP_URL").replace(/\/$/, "");
  if (!appUrl.startsWith("https://")) {
    throw new MomoError("MTN MoMo callbacks require an HTTPS APP_URL.", 503);
  }
  return `${appUrl}/api/payments/webhook`;
}

async function responseData(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { message: text };
  }
}

function providerMessage(
  data: Record<string, unknown>,
  fallback: string
): string {
  const message = data.message ?? data.reason ?? data.code;
  return typeof message === "string" && message.trim() ? message : fallback;
}

async function accessToken(): Promise<string> {
  const apiUser = required("MOMO_API_USER");
  const apiKey = required("MOMO_API_KEY");
  const subscriptionKey = required("MOMO_COLLECTION_SUBSCRIPTION_KEY");
  const cacheKey = `${baseUrl()}|${apiUser}|${subscriptionKey}`;
  const globals = globalThis as MomoGlobals;
  const cached = globals.__momoToken;

  if (
    cached &&
    cached.cacheKey === cacheKey &&
    cached.expiresAt > Date.now() + 60_000
  ) {
    return cached.accessToken;
  }

  const response = await fetch(`${baseUrl()}/collection/token/`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${apiUser}:${apiKey}`).toString(
        "base64"
      )}`,
      "Ocp-Apim-Subscription-Key": subscriptionKey,
    },
    signal: AbortSignal.timeout(20_000),
  });
  const data = await responseData(response);
  const token =
    typeof data.access_token === "string" ? data.access_token : undefined;

  if (!response.ok || !token) {
    throw new MomoError(
      providerMessage(data, "MTN MoMo did not issue an access token."),
      response.status || 502,
      typeof data.code === "string" ? data.code : undefined
    );
  }

  const expiresIn = Number(data.expires_in ?? 3600);
  globals.__momoToken = {
    cacheKey,
    accessToken: token,
    expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
  };
  return token;
}

async function collectionHeaders(): Promise<Record<string, string>> {
  return {
    Authorization: `Bearer ${await accessToken()}`,
    "Ocp-Apim-Subscription-Key": required(
      "MOMO_COLLECTION_SUBSCRIPTION_KEY"
    ),
    "X-Target-Environment": targetEnvironment(),
  };
}

export async function requestToPay(input: {
  referenceId: string;
  externalId: string;
  amount: number;
  currency: string;
  phone: string;
}): Promise<void> {
  const response = await fetch(`${baseUrl()}/collection/v1_0/requesttopay`, {
    method: "POST",
    headers: {
      ...(await collectionHeaders()),
      "Content-Type": "application/json",
      "X-Callback-Url": callbackUrl(),
      "X-Reference-Id": input.referenceId,
    },
    body: JSON.stringify({
      amount: String(input.amount),
      currency: input.currency,
      externalId: input.externalId,
      payer: {
        partyIdType: "MSISDN",
        partyId: input.phone,
      },
      payerMessage: "SORO match stake",
      payeeNote: "SORO seat payment",
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status !== 202) {
    const data = await responseData(response);
    throw new MomoError(
      providerMessage(data, "MTN MoMo rejected the payment request."),
      response.status || 502,
      typeof data.code === "string" ? data.code : undefined
    );
  }
}

export async function getRequestToPay(
  referenceId: string
): Promise<MomoTransaction> {
  const response = await fetch(
    `${baseUrl()}/collection/v1_0/requesttopay/${encodeURIComponent(
      referenceId
    )}`,
    {
      method: "GET",
      headers: await collectionHeaders(),
      signal: AbortSignal.timeout(20_000),
    }
  );
  const data = await responseData(response);

  if (!response.ok) {
    throw new MomoError(
      providerMessage(data, "MTN MoMo could not check this payment."),
      response.status || 502,
      typeof data.code === "string" ? data.code : undefined
    );
  }

  return {
    amount: typeof data.amount === "string" ? data.amount : undefined,
    currency: typeof data.currency === "string" ? data.currency : undefined,
    externalId:
      typeof data.externalId === "string" ? data.externalId : undefined,
    financialTransactionId:
      typeof data.financialTransactionId === "string"
        ? data.financialTransactionId
        : undefined,
    payer:
      data.payer && typeof data.payer === "object"
        ? (data.payer as MomoTransaction["payer"])
        : undefined,
    payerMessage:
      typeof data.payerMessage === "string" ? data.payerMessage : undefined,
    payeeNote:
      typeof data.payeeNote === "string" ? data.payeeNote : undefined,
    status: String(data.status ?? "UNKNOWN").toUpperCase(),
    reason: typeof data.reason === "string" ? data.reason : undefined,
  };
}

export function isMomoReference(referenceId: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    referenceId
  );
}

export function clearMomoTokenCacheForTests() {
  (globalThis as MomoGlobals).__momoToken = undefined;
}
