"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  PLAYER_COLOUR,
  PLAYER_NAME,
  ROWS,
  applyStep,
  createBoard,
  innerRow,
  legalStarts,
  pitKey,
  planMove,
  type Board,
  type PitRef,
  type Player,
} from "./game-engine";

type MatchMode = "free" | "paid";
type Winner = Player | "draw" | null;
type SeatStatus = "idle" | "requesting" | "pending" | "paid";
type Speed = "natural" | "quick";

type MatchStats = {
  moves: number;
  beadsSown: number;
  relays: number;
  captures: number;
  longestRun: number;
};

const EMPTY_STATS: MatchStats = {
  moves: 0,
  beadsSown: 0,
  relays: 0,
  captures: 0,
  longestRun: 0,
};

const otherPlayer = (player: Player): Player =>
  player === "white" ? "black" : "white";

const ownerForRow = (row: string): Player =>
  row === "A" || row === "B" ? "black" : "white";

const formatTime = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60
  ).padStart(2, "0")}`;

const wait = (milliseconds: number) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function Pit({
  pit,
  seeds,
  enabled,
  active,
  landing,
  onSelect,
}: {
  pit: PitRef;
  seeds: number;
  enabled: boolean;
  active: boolean;
  landing: boolean;
  onSelect: (pit: PitRef) => void;
}) {
  const owner = ownerForRow(pit.row);
  const visibleSeeds = Math.min(seeds, 14);

  return (
    <button
      className={`pit pit--${owner} ${enabled ? "pit--enabled" : ""} ${
        active ? "pit--active" : ""
      } ${landing ? "pit--landing" : ""}`}
      disabled={!enabled}
      onClick={() => onSelect(pit)}
      aria-label={`${pitKey(pit)}, ${seeds} beads${
        enabled ? ", available to play" : ""
      }`}
      data-testid={`pit-${pitKey(pit)}`}
    >
      <span className="seed-bed" aria-hidden="true">
        {Array.from({ length: visibleSeeds }).map((_, seed) => (
          <i key={seed} style={{ "--seed": seed } as React.CSSProperties} />
        ))}
      </span>
      <span className="pit-coordinate">{pitKey(pit)}</span>
      <span className="seed-count">{seeds}</span>
    </button>
  );
}

function CaptureBasket({
  player,
  count,
}: {
  player: Player;
  count: number;
}) {
  return (
    <div className={`capture-basket capture-basket--${player}`}>
      <div className="basket-label">
        <span>{PLAYER_NAME[player]}</span>
        <b>{count}</b>
      </div>
      <div className="basket-bowl" aria-label={`${count} captured beads`}>
        <div className="basket-seeds" aria-hidden="true">
          {Array.from({ length: Math.min(count, 24) }).map((_, index) => (
            <i
              key={index}
              style={{ "--basket-seed": index } as React.CSSProperties}
            />
          ))}
        </div>
        {count === 0 && <span>capture pot</span>}
      </div>
    </div>
  );
}

function PlayerCard({
  player,
  active,
  captured,
  direction,
}: {
  player: Player;
  active: boolean;
  captured: number;
  direction: string;
}) {
  return (
    <div className={`player-card ${active ? "player-card--active" : ""}`}>
      <span className={`player-piece player-piece--${player}`} />
      <div className="player-card-copy">
        <span>{PLAYER_NAME[player]}</span>
        <strong>{PLAYER_COLOUR[player]}</strong>
      </div>
      <span className="player-direction">{direction}</span>
      <div className="player-capture">
        <b>{captured}</b>
        <span>captured</span>
      </div>
    </div>
  );
}

export default function Home() {
  const [board, setBoard] = useState<Board>(() => createBoard());
  const [turn, setTurn] = useState<Player>("white");
  const [firstTurns, setFirstTurns] = useState<Record<Player, boolean>>({
    black: true,
    white: true,
  });
  const [baskets, setBaskets] = useState<Record<Player, number>>({
    black: 0,
    white: 0,
  });
  const [winner, setWinner] = useState<Winner>(null);
  const [stats, setStats] = useState<MatchStats>(EMPTY_STATS);
  const [history, setHistory] = useState<string[]>([
    "Board set: two beads in all 32 holes.",
  ]);
  const [mode, setMode] = useState<MatchMode>("free");
  const [animating, setAnimating] = useState(false);
  const [activePit, setActivePit] = useState<string | null>(null);
  const [lastLanding, setLastLanding] = useState<string | null>(null);
  const [hand, setHand] = useState(0);
  const [phase, setPhase] = useState(
    "Player B starts from any non-empty hole in row C."
  );
  const [soundOn, setSoundOn] = useState(true);
  const [speed, setSpeed] = useState<Speed>("natural");
  const [showRules, setShowRules] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [phones, setPhones] = useState(["256", "256"]);
  const [seatStatus, setSeatStatus] = useState<SeatStatus[]>(["idle", "idle"]);
  const [paymentError, setPaymentError] = useState("");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const animationToken = useRef(0);
  const audioContext = useRef<AudioContext | null>(null);

  useEffect(() => {
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - startedAt) / 1000)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const legal = useMemo(
    () => new Set(legalStarts(board, turn).map(pitKey)),
    [board, turn]
  );

  const timing =
    speed === "natural"
      ? { pickup: 520, drop: 390, capture: 170 }
      : { pickup: 230, drop: 150, capture: 90 };

  const playSound = useCallback(
    (kind: "pickup" | "drop" | "capture" | "turn") => {
      if (!soundOn) return;
      try {
        const context = audioContext.current || new AudioContext();
        audioContext.current = context;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const frequencies = {
          pickup: 175,
          drop: 360,
          capture: 620,
          turn: 260,
        };
        oscillator.type = kind === "capture" ? "triangle" : "sine";
        oscillator.frequency.value = frequencies[kind];
        gain.gain.setValueAtTime(kind === "drop" ? 0.045 : 0.065, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          context.currentTime + (kind === "capture" ? 0.18 : 0.1)
        );
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        oscillator.stop(
          context.currentTime + (kind === "capture" ? 0.18 : 0.1)
        );
      } catch {
        setSoundOn(false);
      }
    },
    [soundOn]
  );

  const resetGame = useCallback((nextMode: MatchMode = mode) => {
    animationToken.current += 1;
    setBoard(createBoard());
    setTurn("white");
    setFirstTurns({ black: true, white: true });
    setBaskets({ black: 0, white: 0 });
    setWinner(null);
    setStats(EMPTY_STATS);
    setHistory(["Board set: two beads in all 32 holes."]);
    setMode(nextMode);
    setAnimating(false);
    setActivePit(null);
    setLastLanding(null);
    setHand(0);
    setPhase("Player B starts from any non-empty hole in row C.");
    setStartedAt(Date.now());
    setElapsed(0);
  }, [mode]);

  const runMove = useCallback(
    async (start: PitRef) => {
      if (animating || winner || !legal.has(pitKey(start))) return;

      const player = turn;
      const token = animationToken.current + 1;
      animationToken.current = token;
      const plan = planMove(board, player, start, firstTurns[player]);
      const nextBaskets = {
        ...baskets,
        [player]: baskets[player] + plan.captured,
      };

      setAnimating(true);
      setLastLanding(null);
      setPhase(`${PLAYER_NAME[player]} lifts ${pitKey(start)}.`);

      for (const step of plan.steps) {
        if (animationToken.current !== token) return;
        setActivePit(pitKey(step.pit));

        if (step.kind === "pickup") {
          setBoard((current) => applyStep(current, step));
          setHand(step.count);
          setPhase(
            step.reason === "start"
              ? `${PLAYER_NAME[player]} lifts ${step.count} from ${pitKey(
                  step.pit
                )}.`
              : `${pitKey(step.pit)} has ${step.count}; lift and relay.`
          );
          playSound("pickup");
          await wait(timing.pickup);
        } else if (step.kind === "drop") {
          setBoard((current) => applyStep(current, step));
          setHand((count) => Math.max(0, count - 1));
          setPhase(`Place one bead in ${pitKey(step.pit)}.`);
          playSound("drop");
          await wait(timing.drop);
        } else {
          setBoard((current) => applyStep(current, step));
          setBaskets((current) => ({
            ...current,
            [player]: current[player] + 1,
          }));
          setPhase(
            `Capture from ${pitKey(step.pit)} into ${
              PLAYER_NAME[player]
            }'s pot.`
          );
          playSound("capture");
          await wait(timing.capture);
        }
      }

      if (animationToken.current !== token) return;

      const next = otherPlayer(player);
      const nextLegal = legalStarts(plan.board, next);
      const majorityWinner =
        nextBaskets[player] > 32
          ? player
          : nextBaskets[next] > 32
          ? next
          : null;
      const noMoveWinner =
        nextLegal.length === 0
          ? nextBaskets.black === nextBaskets.white
            ? "draw"
            : nextBaskets.black > nextBaskets.white
            ? "black"
            : "white"
          : null;
      const resultWinner: Winner = majorityWinner || noMoveWinner;

      setBoard(plan.board);
      setBaskets(nextBaskets);
      setFirstTurns((current) => ({ ...current, [player]: false }));
      setLastLanding(pitKey(plan.landing));
      setActivePit(null);
      setHand(0);
      setStats((current) => ({
        moves: current.moves + 1,
        beadsSown: current.beadsSown + plan.sownCount,
        relays: current.relays + plan.relayCount,
        captures: current.captures + (plan.captured > 0 ? 1 : 0),
        longestRun: Math.max(current.longestRun, plan.sownCount),
      }));
      setHistory((current) =>
        [
          `${PLAYER_NAME[player]}: ${pitKey(start)} → ${pitKey(
            plan.landing
          )} · ${plan.sownCount} placed · ${plan.captured} captured`,
          ...current,
        ].slice(0, 7)
      );

      if (resultWinner) {
        setWinner(resultWinner);
        setPhase(
          resultWinner === "draw"
            ? "The match ends level."
            : `${PLAYER_NAME[resultWinner]} wins with ${
                nextBaskets[resultWinner]
              } captured beads.`
        );
      } else {
        setTurn(next);
        setPhase(
          plan.captured > 0
            ? `${PLAYER_NAME[player]} captured ${plan.captured}. ${
                PLAYER_NAME[next]
              } now starts from row ${innerRow(next)}.`
            : `${pitKey(plan.landing)} stopped the run${
                plan.landing.row === innerRow(player)
                  ? " with no opposite beads to collect"
                  : " in the outer row, so there is no capture"
              }. ${PLAYER_NAME[next]}'s turn.`
        );
        playSound("turn");
      }

      setAnimating(false);
    },
    [
      animating,
      baskets,
      board,
      firstTurns,
      legal,
      playSound,
      timing.capture,
      timing.drop,
      timing.pickup,
      turn,
      winner,
    ]
  );

  function openPaidMatch() {
    setPaymentError("");
    setSeatStatus(["idle", "idle"]);
    setShowPayment(true);
  }

  async function collectSeat(seat: number) {
    const phone = phones[seat];
    if (!/^256\d{9}$/.test(phone)) {
      setPaymentError("Use the Uganda format 2567XXXXXXXX for both players.");
      return;
    }

    setPaymentError("");
    setSeatStatus((current) =>
      current.map((status, index) => (index === seat ? "requesting" : status))
    );

    try {
      const response = await fetch("/api/payments/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: 500,
          currency: "UGX",
          phone,
          seat: seat + 1,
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

      setSeatStatus((current) =>
        current.map((status, index) => (index === seat ? "pending" : status))
      );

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
          setSeatStatus((current) =>
            current.map((status, index) => (index === seat ? "paid" : status))
          );
          return;
        }
        if (providerStatus === "FAILED" || providerStatus === "CANCELLED") {
          throw new Error(statusData.message || `Payment ${providerStatus}.`);
        }
      }

      throw new Error(
        "Payment is still pending. Confirm it on the phone, then try again."
      );
    } catch (error) {
      setSeatStatus((current) =>
        current.map((status, index) => (index === seat ? "idle" : status))
      );
      setPaymentError(
        error instanceof Error ? error.message : "Payment could not be completed."
      );
    }
  }

  function startPaidMatch() {
    if (!seatStatus.every((status) => status === "paid")) return;
    resetGame("paid");
    setShowPayment(false);
  }

  const columns = Array.from({ length: 8 }, (_, index) => index + 1);
  const winnerLabel =
    winner === "draw" ? "Draw" : winner ? PLAYER_NAME[winner] : null;

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" aria-label="SORO home">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>
            <b>SORO</b>
            <small>Traditional Lugbara board game</small>
          </span>
        </a>
        <div className="topbar-actions">
          <button className="text-button" onClick={() => setShowRules(true)}>
            Rules
          </button>
          <button
            className={`sound-button ${soundOn ? "sound-button--on" : ""}`}
            onClick={() => setSoundOn((value) => !value)}
            aria-label={soundOn ? "Mute move sounds" : "Turn on move sounds"}
          >
            <span aria-hidden="true">{soundOn ? "♪" : "×"}</span>
            {soundOn ? "Sound on" : "Muted"}
          </button>
          <span className={`mode-pill mode-pill--${mode}`}>
            {mode === "free" ? "Free local match" : "Live stake · 500 UGX"}
          </span>
        </div>
      </header>

      <section className="game-shell">
        <div className="intro-strip">
          <div>
            <span className="eyebrow">Local multiplayer · Lugbara tradition</span>
            <h1>Lift the beads. Follow your left.</h1>
            <p>
              A four-row game of rhythm and foresight. White begins; one person
              can control both sides while the rules are refined.
            </p>
          </div>
          <div className="match-actions">
            <button
              className="secondary-button"
              onClick={() => resetGame("free")}
            >
              <span>Start again</span>
              <b>Free match</b>
            </button>
            <button className="stake-button" onClick={openPaidMatch}>
              <span>Silicon Pay · live collection</span>
              <b>500 UGX each</b>
            </button>
          </div>
        </div>

        <div className="play-grid">
          <section className="board-zone" aria-label="SORO game board">
            <PlayerCard
              player="black"
              active={turn === "black" && !winner}
              captured={baskets.black}
              direction="your left →"
            />

            <div className="board-and-baskets">
              <CaptureBasket player="white" count={baskets.white} />

              <div className="board-wrap">
                <div className="coordinate-row coordinate-row--top">
                  <span />
                  {columns.map((column) => (
                    <b key={column}>{column}</b>
                  ))}
                </div>

                <div className="board">
                  {hand > 0 && (
                    <div className="hand-tracker" aria-live="polite">
                      <span className={`player-piece player-piece--${turn}`} />
                      <div>
                        <b>{hand}</b>
                        <small>in hand</small>
                      </div>
                    </div>
                  )}
                  <div className="board-ridge" aria-hidden="true" />

                  {ROWS.map((row) => (
                    <div
                      className={`pit-row pit-row--${row} ${
                        row === "B" ? "pit-row--middle-top" : ""
                      } ${row === "C" ? "pit-row--middle-bottom" : ""}`}
                      key={row}
                    >
                      <span className="row-label">{row}</span>
                      {columns.map((column) => {
                        const pit: PitRef = { row, column };
                        const key = pitKey(pit);
                        return (
                          <Pit
                            key={key}
                            pit={pit}
                            seeds={board[row][column - 1]}
                            enabled={
                              !animating &&
                              !winner &&
                              ownerForRow(row) === turn &&
                              legal.has(key)
                            }
                            active={activePit === key}
                            landing={lastLanding === key}
                            onSelect={runMove}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>

                <div className="coordinate-row coordinate-row--bottom">
                  <span />
                  {columns.map((column) => (
                    <b key={column}>{column}</b>
                  ))}
                </div>
              </div>

              <CaptureBasket player="black" count={baskets.black} />
            </div>

            <PlayerCard
              player="white"
              active={turn === "white" && !winner}
              captured={baskets.white}
              direction="← your left"
            />

            <div className="turn-banner" role="status" aria-live="polite">
              <span
                className={`turn-dot turn-dot--${
                  winner && winner !== "draw" ? winner : turn
                }`}
                aria-hidden="true"
              />
              <div>
                <strong>
                  {winnerLabel
                    ? `${winnerLabel}${winner === "draw" ? "" : " wins"}`
                    : animating
                    ? "Run in motion"
                    : `${PLAYER_NAME[turn]} · ${PLAYER_COLOUR[turn]} to move`}
                </strong>
                <p>{phase}</p>
              </div>
              <div className="turn-controls">
                <label>
                  <span>Motion</span>
                  <select
                    value={speed}
                    onChange={(event) => setSpeed(event.target.value as Speed)}
                    disabled={animating}
                  >
                    <option value="natural">Natural</option>
                    <option value="quick">Quick test</option>
                  </select>
                </label>
                <button onClick={() => resetGame()}>Restart</button>
              </div>
            </div>
          </section>

          <aside className="match-dashboard">
            <section className="dashboard-hero">
              <div className="section-heading">
                <span>Match dashboard</span>
                <span className="live-label">
                  <i /> Local multiplayer
                </span>
              </div>
              <div className="dashboard-turn">
                <span className={`player-piece player-piece--${turn}`} />
                <div>
                  <small>Current seat</small>
                  <strong>{winnerLabel || PLAYER_NAME[turn]}</strong>
                </div>
              </div>
              <div className="score-line">
                <div>
                  <span>Player A</span>
                  <b>{baskets.black}</b>
                </div>
                <i />
                <div>
                  <span>Player B</span>
                  <b>{baskets.white}</b>
                </div>
              </div>
            </section>

            <section className="dashboard-section">
              <div className="section-heading">
                <span>Match stats</span>
                <span>{formatTime(elapsed)}</span>
              </div>
              <div className="stats-grid">
                <div>
                  <b>{stats.moves}</b>
                  <span>moves</span>
                </div>
                <div>
                  <b>{stats.beadsSown}</b>
                  <span>placed</span>
                </div>
                <div>
                  <b>{stats.relays}</b>
                  <span>relays</span>
                </div>
                <div>
                  <b>{stats.captures}</b>
                  <span>captures</span>
                </div>
                <div>
                  <b>{stats.longestRun}</b>
                  <span>longest run</span>
                </div>
                <div>
                  <b>{mode === "paid" ? "1K" : "—"}</b>
                  <span>pot UGX</span>
                </div>
              </div>
            </section>

            <section className="dashboard-section dashboard-section--history">
              <div className="section-heading">
                <span>Run history</span>
                <span>latest first</span>
              </div>
              <ol className="move-log">
                {history.map((entry, index) => (
                  <li key={`${entry}-${index}`}>
                    <span>{stats.moves - index > 0 ? stats.moves - index : "•"}</span>
                    <p>{entry}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="dashboard-rule">
              <span className="rule-index">B/C</span>
              <div>
                <strong>Inner-row starts</strong>
                <p>
                  Player A chooses row B. Player B chooses row C. Stopping in an
                  outer row ends the turn without capture.
                </p>
              </div>
            </section>
          </aside>
        </div>
      </section>

      <footer>
        <p>
          SORO · A traditional Lugbara game · Built for self-hosting
        </p>
        <span>Silicon Pay live collection adapter included</span>
      </footer>

      {showPayment && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal payment-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-title"
          >
            <button
              className="modal-close"
              onClick={() => setShowPayment(false)}
              aria-label="Close payment lobby"
            >
              ×
            </button>
            <span className="eyebrow">Silicon Pay · live mobile money</span>
            <h2 id="payment-title">Fund both match seats</h2>
            <p className="modal-copy">
              Each player contributes 500 UGX. The match unlocks only after the
              provider confirms both transactions as successful.
            </p>

            <div className="seat-list">
              {[0, 1].map((seat) => {
                const player: Player = seat === 0 ? "black" : "white";
                const status = seatStatus[seat];
                return (
                  <div className="payment-seat" key={seat}>
                    <div className="payment-seat-heading">
                      <span className={`player-piece player-piece--${player}`} />
                      <div>
                        <strong>{PLAYER_NAME[player]}</strong>
                        <span>500 UGX · {PLAYER_COLOUR[player]}</span>
                      </div>
                      <em className={`seat-status seat-status--${status}`}>
                        {status === "idle"
                          ? "Not paid"
                          : status === "requesting"
                          ? "Sending…"
                          : status === "pending"
                          ? "Confirm on phone"
                          : "✓ Paid"}
                      </em>
                    </div>
                    <div className="payment-seat-action">
                      <input
                        value={phones[seat]}
                        onChange={(event) =>
                          setPhones((current) =>
                            current.map((phone, index) =>
                              index === seat
                                ? event.target.value.replace(/\D/g, "")
                                : phone
                            )
                          )
                        }
                        inputMode="tel"
                        aria-label={`${PLAYER_NAME[player]} mobile money number`}
                        placeholder="2567XXXXXXXX"
                        disabled={status !== "idle"}
                      />
                      <button
                        onClick={() => collectSeat(seat)}
                        disabled={status !== "idle"}
                      >
                        Request payment
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {paymentError && <p className="form-error">{paymentError}</p>}

            <div className="settlement-line">
              <span>Gross match pot</span>
              <b>1,000 UGX</b>
              <span>Winner settlement</span>
              <b>Pot less confirmed provider charges</b>
            </div>

            <button
              className="primary-button"
              disabled={!seatStatus.every((status) => status === "paid")}
              onClick={startPaidMatch}
            >
              Open paid match
            </button>
            <small className="safety-note">
              SORO never asks for a PIN. Silicon Pay sends the approval prompt
              directly to each player&apos;s phone.
            </small>
          </section>
        </div>
      )}

      {showRules && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal rules-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rules-title"
          >
            <button
              className="modal-close"
              onClick={() => setShowRules(false)}
              aria-label="Close rules"
            >
              ×
            </button>
            <span className="eyebrow">Rules reconstructed from your runs</span>
            <h2 id="rules-title">Follow the left of the player.</h2>
            <ol>
              <li>
                <b>Set</b>
                <p>
                  Two players use 32 holes, A1–D8. Every hole begins with two
                  beads. Player A is Black; Player B is White.
                </p>
              </li>
              <li>
                <b>Start</b>
                <p>
                  White begins from row C. Black starts from row B. Every new
                  run must begin from a non-empty inner-row hole.
                </p>
              </li>
              <li>
                <b>Open</b>
                <p>
                  On each player&apos;s first run, their original pair splits
                  to the two adjacent holes; the three on their left are lifted
                  to continue.
                </p>
              </li>
              <li>
                <b>Relay</b>
                <p>
                  Sow one bead at a time along that player&apos;s left-hand
                  route. If the final bead joins other beads, lift the whole
                  hole and continue.
                </p>
              </li>
              <li>
                <b>Capture</b>
                <p>
                  A run stops when its final bead lands in an empty hole. If
                  that hole is in the inner row, capture both opposing holes in
                  the same column. Outer-row stops do not capture.
                </p>
              </li>
            </ol>
            <button className="primary-button" onClick={() => setShowRules(false)}>
              Return to the board
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
