"use client";

import { useState } from "react";
import { PLAYER_COLOUR, PLAYER_NAME, type Player } from "./game-engine";

type Stage = "idle" | "requesting" | "pending" | "confirming" | "paid";

const wait = (milliseconds: number) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

/**
 * Funds one seat of a staked online match.
 *
 * Each player pays their own seat from their own device. The collection is
 * requested here, but the seat is only marked funded after the server has
 * re-checked the reference with the provider.
 */
export function SeatPayment({
  matchId,
  token,
  seat,
  stake,
  onLeave,
}: {
  matchId: string;
  token: string;
  seat: Player;
  stake: number;
  onLeave: () => void;
}) {
  const [phone, setPhone] = useState("256");
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState("");

  const pay = async () => {
    if (!/^256\d{9}$/.test(phone)) {
      setError("Use the Uganda format 2567XXXXXXXX.");
      return;
    }
    setError("");
    setStage("requesting");

    try {
      const response = await fetch("/api/payments/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: stake,
          currency: "UGX",
          phone,
          seat: seat === "white" ? 2 : 1,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        txRef?: string;
        message?: string;
      };
      if (!response.ok || !data.ok || !data.txRef) {
        throw new Error(data.message || "Silicon Pay rejected the collection.");
      }

      setStage("pending");

      for (let attempt = 0; attempt < 20; attempt += 1) {
        await wait(3000);
        const statusResponse = await fetch("/api/payments/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txRef: data.txRef }),
        });
        const statusData = (await statusResponse.json()) as {
          status?: string;
          message?: string;
        };
        const providerStatus = statusData.status?.toUpperCase();

        if (providerStatus === "SUCCESSFUL") {
          setStage("confirming");
          const claim = await fetch(`/api/match/${matchId}/paid`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token, txRef: data.txRef }),
          });
          const claimData = (await claim.json()) as {
            ok?: boolean;
            message?: string;
          };
          if (!claimData.ok) {
            throw new Error(claimData.message || "The seat could not be funded.");
          }
          setStage("paid");
          return;
        }
        if (providerStatus === "FAILED" || providerStatus === "CANCELLED") {
          throw new Error(statusData.message || `Payment ${providerStatus}.`);
        }
      }

      throw new Error(
        "Payment is still pending. Confirm it on the phone, then try again."
      );
    } catch (caught) {
      setStage("idle");
      setError(
        caught instanceof Error ? caught.message : "Payment could not be completed."
      );
    }
  };

  const busy = stage !== "idle";

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="seat-payment-title"
      >
        <span className="label">Silicon Pay · live mobile money</span>
        <h2 id="seat-payment-title">Fund your seat</h2>
        <p className="modal-copy">
          You are seated as{" "}
          <b>
            {PLAYER_NAME[seat]} · {PLAYER_COLOUR[seat]}
          </b>
          . Your stake is {stake} UGX; your opponent pays theirs from their own
          device. The board unlocks when both seats are funded.
        </p>

        <label className="field">
          <span className="label">Your mobile money number</span>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))}
            inputMode="tel"
            placeholder="2567XXXXXXXX"
            disabled={busy}
          />
        </label>

        {error && <p className="form-error">{error}</p>}

        <div className="settlement-line">
          <span>Your stake</span>
          <b>{stake.toLocaleString()} UGX</b>
          <span>Match pot</span>
          <b>{(stake * 2).toLocaleString()} UGX</b>
        </div>

        <button className="primary-button" onClick={pay} disabled={busy}>
          {stage === "idle"
            ? `Pay ${stake} UGX`
            : stage === "requesting"
            ? "Sending the request…"
            : stage === "pending"
            ? "Approve the prompt on your phone…"
            : stage === "confirming"
            ? "Confirming with the provider…"
            : "Waiting for your opponent to pay…"}
        </button>

        <button
          className="primary-button primary-button--ghost"
          onClick={onLeave}
          disabled={busy}
        >
          Leave this match
        </button>

        <small className="safety-note">
          SORO never asks for a PIN. Silicon Pay sends the approval prompt
          directly to your phone, and your seat is only credited once the
          provider confirms the payment to our server.
        </small>
      </section>
    </div>
  );
}
