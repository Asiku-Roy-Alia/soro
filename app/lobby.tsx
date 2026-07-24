"use client";

import { useCallback, useEffect, useState } from "react";
import { PLAYER_COLOUR, PLAYER_NAME, type Player } from "./game-engine";
import { AI_LEVELS, type RemoteMatch, type Session } from "./use-soro";

const STAKE = 500;

type Panel = "home" | "computer" | "online";

export function Lobby({
  onStart,
  initialCode,
}: {
  onStart: (session: Session) => void;
  initialCode: string | null;
}) {
  const [panel, setPanel] = useState<Panel>(initialCode ? "online" : "home");
  const [levelId, setLevelId] = useState(2);
  const [humanSeat, setHumanSeat] = useState<Player>("white");
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode ?? "");
  const [stake, setStake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{
    match: RemoteMatch;
    token: string;
    seat: Player;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("soro-name");
      if (saved) setName(saved);
    } catch {
      // No stored name; the field simply starts empty.
    }
  }, []);

  const rememberName = (value: string) => {
    setName(value);
    try {
      window.localStorage.setItem("soro-name", value);
    } catch {
      // Not being able to remember a display name is not worth surfacing.
    }
  };

  const createMatch = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name || "Player", stake }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        match?: RemoteMatch;
        token?: string;
        seat?: Player;
        message?: string;
      };
      if (!data.ok || !data.match || !data.token || !data.seat) {
        throw new Error(data.message || "Could not open a match.");
      }
      setCreated({ match: data.match, token: data.token, seat: data.seat });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open a match.");
    } finally {
      setBusy(false);
    }
  }, [name, stake]);

  const joinMatch = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/match/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.toUpperCase().trim(), name: name || "Player" }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        match?: RemoteMatch;
        token?: string;
        seat?: Player;
        message?: string;
      };
      if (!data.ok || !data.match || !data.token || !data.seat) {
        throw new Error(data.message || "Could not join that match.");
      }
      onStart({
        mode: "online",
        matchId: data.match.id,
        code: data.match.code,
        token: data.token,
        seat: data.seat,
        stake: data.match.stake,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not join that match.");
    } finally {
      setBusy(false);
    }
  }, [code, name, onStart]);

  const enterCreated = () => {
    if (!created) return;
    onStart({
      mode: "online",
      matchId: created.match.id,
      code: created.match.code,
      token: created.token,
      seat: created.seat,
      stake: created.match.stake,
    });
  };

  const shareLink =
    created && typeof window !== "undefined"
      ? `${window.location.origin}/?join=${created.match.code}`
      : "";

  return (
    <div className="lobby">
      <div className="lobby-head">
        <span className="label">SORO</span>
        <h1>Choose your table</h1>
        <p>
          A traditional Lugbara board game of lifting, sowing and capture. Learn
          it against the machine, then take on someone across the room or across
          the country.
        </p>
      </div>

      {panel === "home" && (
        <div className="mode-grid">
          <button className="mode-card" onClick={() => setPanel("online")}>
            <span className="mode-icon" aria-hidden="true">
              <i className="bead-swatch bead-swatch--white" />
              <i className="bead-swatch bead-swatch--black" />
            </span>
            <strong>Play another person</strong>
            <p>
              Open a match, send the code, and play from two devices. Moves are
              refereed by the server.
            </p>
            <em>Online</em>
          </button>

          <button className="mode-card" onClick={() => setPanel("computer")}>
            <span className="mode-icon mode-icon--cpu" aria-hidden="true">
              ⚙
            </span>
            <strong>Play the computer</strong>
            <p>
              Four opponents, from one that barely looks ahead to one that
              searches fourteen moves deep.
            </p>
            <em>Single player</em>
          </button>

          <button
            className="mode-card"
            onClick={() => onStart({ mode: "hotseat" })}
          >
            <span className="mode-icon" aria-hidden="true">
              ⇄
            </span>
            <strong>Two players, one screen</strong>
            <p>
              Both sides on this device. Useful for teaching the game, or for
              checking a rule by hand.
            </p>
            <em>Hotseat</em>
          </button>
        </div>
      )}

      {panel === "computer" && (
        <div className="lobby-panel">
          <button className="lobby-back" onClick={() => setPanel("home")}>
            ← All modes
          </button>
          <h2>Pick an opponent</h2>
          <div className="level-list">
            {AI_LEVELS.map((level) => (
              <button
                key={level.id}
                className={`level-card ${levelId === level.id ? "level-card--on" : ""}`}
                onClick={() => setLevelId(level.id)}
                aria-pressed={levelId === level.id}
              >
                <span className="level-rank" aria-hidden="true">
                  {"●".repeat(level.id)}
                  <i>{"●".repeat(4 - level.id)}</i>
                </span>
                <strong>{level.name}</strong>
                <p>{level.blurb}</p>
              </button>
            ))}
          </div>

          <div className="seat-choice">
            <span className="label">You play</span>
            <div>
              {(["white", "black"] as Player[]).map((seat) => (
                <button
                  key={seat}
                  className={`seat-chip ${humanSeat === seat ? "seat-chip--on" : ""}`}
                  onClick={() => setHumanSeat(seat)}
                  aria-pressed={humanSeat === seat}
                >
                  <i className={`bead-swatch bead-swatch--${seat}`} />
                  {PLAYER_NAME[seat]} · {PLAYER_COLOUR[seat]}
                  {seat === "white" && <em>opens</em>}
                </button>
              ))}
            </div>
          </div>

          <button
            className="primary-button"
            onClick={() => onStart({ mode: "computer", levelId, humanSeat })}
          >
            Start the game
          </button>
        </div>
      )}

      {panel === "online" && (
        <div className="lobby-panel">
          <button
            className="lobby-back"
            onClick={() => {
              setPanel("home");
              setCreated(null);
              setError("");
            }}
          >
            ← All modes
          </button>

          {created ? (
            <>
              <h2>Your match is open</h2>
              <p className="lobby-copy">
                Send this code to your opponent. You are seated as{" "}
                <b>
                  {PLAYER_NAME[created.seat]} · {PLAYER_COLOUR[created.seat]}
                </b>
                {created.seat === "white"
                  ? ", so you open."
                  : ", so they open."}
              </p>
              <div className="code-display">
                <span className="label">Match code</span>
                <b>{created.match.code}</b>
              </div>
              <label className="field">
                <span className="label">Or send the link</span>
                <input readOnly value={shareLink} onFocus={(e) => e.target.select()} />
              </label>
              <button className="primary-button" onClick={enterCreated}>
                Go to the board
              </button>
              <small className="safety-note">
                The board waits until someone joins with the code.
              </small>
            </>
          ) : (
            <>
              <h2>Play another person</h2>
              <label className="field">
                <span className="label">Your name</span>
                <input
                  value={name}
                  onChange={(event) => rememberName(event.target.value)}
                  placeholder="Player"
                  maxLength={24}
                />
              </label>

              <div className="stake-choice">
                <span className="label">Stake</span>
                <div>
                  <button
                    className={`seat-chip ${stake === 0 ? "seat-chip--on" : ""}`}
                    onClick={() => setStake(0)}
                    aria-pressed={stake === 0}
                  >
                    Free match
                  </button>
                  <button
                    className={`seat-chip ${stake === STAKE ? "seat-chip--on" : ""}`}
                    onClick={() => setStake(STAKE)}
                    aria-pressed={stake === STAKE}
                  >
                    {STAKE} UGX each
                  </button>
                </div>
              </div>

              <button
                className="primary-button"
                onClick={createMatch}
                disabled={busy}
              >
                {busy ? "Opening…" : "Open a new match"}
              </button>

              <div className="lobby-divider">
                <span>or join one</span>
              </div>

              <label className="field">
                <span className="label">Match code</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="ABC123"
                  maxLength={6}
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </label>
              <button
                className="primary-button primary-button--ghost"
                onClick={joinMatch}
                disabled={busy || code.trim().length < 6}
              >
                {busy ? "Joining…" : "Join match"}
              </button>
            </>
          )}

          {error && <p className="form-error">{error}</p>}
        </div>
      )}
    </div>
  );
}
