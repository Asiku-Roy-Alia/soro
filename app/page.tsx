"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Player = "white" | "black";
type Opponent = "friend" | "ai";
type MatchMode = "free" | "paid";
type Board = Record<Player, number[]>;

type MoveResult = {
  board: Board;
  landing: number;
  captured: number;
  relayCount: number;
};

const PLAYER_LABEL: Record<Player, string> = {
  white: "Ivory",
  black: "Onyx",
};

const rows = {
  blackOuter: [7, 6, 5, 4, 3, 2, 1, 0],
  blackInner: [15, 14, 13, 12, 11, 10, 9, 8],
  whiteInner: [8, 9, 10, 11, 12, 13, 14, 15],
  whiteOuter: [0, 1, 2, 3, 4, 5, 6, 7],
};

function freshBoard(): Board {
  return {
    white: Array(16).fill(2),
    black: Array(16).fill(2),
  };
}

function other(player: Player): Player {
  return player === "white" ? "black" : "white";
}

function totalSeeds(pits: number[]) {
  return pits.reduce((sum, value) => sum + value, 0);
}

function playMove(board: Board, player: Player, start: number): MoveResult {
  const nextBoard: Board = {
    white: [...board.white],
    black: [...board.black],
  };
  const own = nextBoard[player];
  const rival = nextBoard[other(player)];
  let hand = own[start];
  let current = start;
  let relayCount = 0;
  let safety = 0;

  own[start] = 0;

  while (hand > 0 && safety < 2048) {
    while (hand > 0) {
      current = (current + 15) % 16;
      own[current] += 1;
      hand -= 1;
    }

    if (own[current] > 1) {
      hand = own[current];
      own[current] = 0;
      relayCount += 1;
    }
    safety += 1;
  }

  const column = current % 8;
  const captured = rival[column] + rival[column + 8];
  rival[column] = 0;
  rival[column + 8] = 0;

  return {
    board: nextBoard,
    landing: current,
    captured,
    relayCount,
  };
}

function legalMoves(board: Board, player: Player, firstMove: boolean) {
  return board[player]
    .map((seeds, index) => ({ seeds, index }))
    .filter(({ seeds, index }) => seeds > 0 && (!firstMove || index >= 8))
    .map(({ index }) => index);
}

function findWinner(board: Board, captures: Record<Player, number>) {
  if (captures.white >= 33) return "white" as const;
  if (captures.black >= 33) return "black" as const;
  if (totalSeeds(board.black) === 0) return "white" as const;
  if (totalSeeds(board.white) === 0) return "black" as const;
  return null;
}

function chooseAiMove(board: Board) {
  const candidates = legalMoves(board, "black", false);
  return candidates
    .map((index) => {
      const result = playMove(board, "black", index);
      return {
        index,
        score:
          result.captured * 100 +
          result.relayCount * 3 +
          result.board.black[result.landing],
      };
    })
    .sort((a, b) => b.score - a.score)[0]?.index;
}

function Pit({
  seeds,
  index,
  player,
  enabled,
  lastLanding,
  onPlay,
}: {
  seeds: number;
  index: number;
  player: Player;
  enabled: boolean;
  lastLanding: boolean;
  onPlay: (index: number) => void;
}) {
  const visibleSeeds = Math.min(seeds, 12);
  return (
    <button
      className={`pit pit--${player} ${enabled ? "pit--enabled" : ""} ${
        lastLanding ? "pit--landing" : ""
      }`}
      disabled={!enabled}
      onClick={() => onPlay(index)}
      aria-label={`${PLAYER_LABEL[player]} pit ${index + 1}, ${seeds} seeds${
        enabled ? ", available to play" : ""
      }`}
      data-testid={`${player}-pit-${index}`}
    >
      <span className="seed-bed" aria-hidden="true">
        {Array.from({ length: visibleSeeds }).map((_, seed) => (
          <i key={seed} style={{ "--seed": seed } as React.CSSProperties} />
        ))}
      </span>
      <span className="seed-count">{seeds}</span>
    </button>
  );
}

function PlayerBadge({
  player,
  active,
  captures,
  subtitle,
}: {
  player: Player;
  active: boolean;
  captures: number;
  subtitle: string;
}) {
  return (
    <div className={`player-badge ${active ? "player-badge--active" : ""}`}>
      <span className={`player-stone player-stone--${player}`} />
      <div>
        <strong>{PLAYER_LABEL[player]}</strong>
        <span>{subtitle}</span>
      </div>
      <div className="capture-score">
        <b>{captures}</b>
        <span>captured</span>
      </div>
    </div>
  );
}

export default function Home() {
  const [board, setBoard] = useState<Board>(() => freshBoard());
  const [turn, setTurn] = useState<Player>("white");
  const [moveCount, setMoveCount] = useState(0);
  const [captures, setCaptures] = useState<Record<Player, number>>({
    white: 0,
    black: 0,
  });
  const [winner, setWinner] = useState<Player | null>(null);
  const [opponent, setOpponent] = useState<Opponent>("ai");
  const [mode, setMode] = useState<MatchMode>("free");
  const [lastLanding, setLastLanding] = useState<{
    player: Player;
    index: number;
  } | null>(null);
  const [status, setStatus] = useState(
    "Ivory opens. Choose a pit from the inner row."
  );
  const [log, setLog] = useState<string[]>([
    "The board is set with two seeds in every pit.",
  ]);
  const [showLobby, setShowLobby] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [phone, setPhone] = useState("256");
  const [paidSeats, setPaidSeats] = useState([false, false]);
  const [payingSeat, setPayingSeat] = useState<number | null>(null);
  const [paymentError, setPaymentError] = useState("");

  const firstMove = moveCount === 0;
  const available = useMemo(
    () => new Set(legalMoves(board, turn, firstMove)),
    [board, turn, firstMove]
  );

  const resetGame = useCallback(
    (nextMode: MatchMode = mode, nextOpponent: Opponent = opponent) => {
      setBoard(freshBoard());
      setTurn("white");
      setMoveCount(0);
      setCaptures({ white: 0, black: 0 });
      setWinner(null);
      setLastLanding(null);
      setMode(nextMode);
      setOpponent(nextOpponent);
      setStatus("Ivory opens. Choose a pit from the inner row.");
      setLog(["The board is set with two seeds in every pit."]);
    },
    [mode, opponent]
  );

  const makeMove = useCallback(
    (index: number, player: Player) => {
      if (winner || player !== turn) return;
      if (!legalMoves(board, player, moveCount === 0).includes(index)) return;

      const result = playMove(board, player, index);
      const nextCaptures = {
        ...captures,
        [player]: captures[player] + result.captured,
      };
      const nextWinner = findWinner(result.board, nextCaptures);
      const nextPlayer = other(player);

      setBoard(result.board);
      setCaptures(nextCaptures);
      setLastLanding({ player, index: result.landing });
      setMoveCount((count) => count + 1);
      setLog((items) =>
        [
          `${PLAYER_LABEL[player]} played pit ${index + 1}, relayed ${
            result.relayCount
          } ${result.relayCount === 1 ? "time" : "times"}, and captured ${
            result.captured
          }.`,
          ...items,
        ].slice(0, 5)
      );

      if (nextWinner) {
        setWinner(nextWinner);
        setStatus(`${PLAYER_LABEL[nextWinner]} wins the board.`);
      } else {
        setTurn(nextPlayer);
        setStatus(
          result.captured
            ? `${PLAYER_LABEL[player]} captured ${result.captured}. ${
                PLAYER_LABEL[nextPlayer]
              } to move.`
            : `No seeds opposite the landing pit. ${
                PLAYER_LABEL[nextPlayer]
              } to move.`
        );
      }
    },
    [board, captures, moveCount, turn, winner]
  );

  useEffect(() => {
    if (opponent !== "ai" || turn !== "black" || winner) return;
    const timer = window.setTimeout(() => {
      const move = chooseAiMove(board);
      if (move !== undefined) makeMove(move, "black");
    }, 650);
    return () => window.clearTimeout(timer);
  }, [board, makeMove, opponent, turn, winner]);

  function startFree(nextOpponent: Opponent) {
    resetGame("free", nextOpponent);
    setShowLobby(false);
  }

  function openPaidLobby(nextOpponent: Opponent) {
    setOpponent(nextOpponent);
    setPaidSeats(nextOpponent === "ai" ? [false, true] : [false, false]);
    setPaymentError("");
    setShowLobby(true);
  }

  async function paySeat(seat: number) {
    if (!/^256\d{9}$/.test(phone)) {
      setPaymentError("Enter a Ugandan number in the format 2567XXXXXXXX.");
      return;
    }
    setPaymentError("");
    setPayingSeat(seat);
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
        message?: string;
      };
      if (!response.ok || !data.ok) {
        throw new Error(data.message || "Payment request was not accepted.");
      }
      setPaidSeats((seats) =>
        seats.map((paid, index) => (index === seat ? true : paid))
      );
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : "Payment request failed."
      );
    } finally {
      setPayingSeat(null);
    }
  }

  function startPaidDemo() {
    if (!paidSeats.every(Boolean)) return;
    resetGame("paid", opponent);
    setShowLobby(false);
  }

  const boardRows = [
    { player: "black" as const, indexes: rows.blackOuter },
    { player: "black" as const, indexes: rows.blackInner },
    { player: "white" as const, indexes: rows.whiteInner },
    { player: "white" as const, indexes: rows.whiteOuter },
  ];

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" aria-label="Sente board game home">
          <span className="brand-mark">
            <i />
            <i />
            <i />
          </span>
          <span>
            <b>SENTE</b>
            <small>an omweso-inspired game</small>
          </span>
        </a>
        <div className="topbar-actions">
          <button className="text-button" onClick={() => setShowRules(true)}>
            How to play
          </button>
          <span className={`mode-pill mode-pill--${mode}`}>
            {mode === "free" ? "Free board" : "Paid demo · 500 UGX"}
          </span>
        </div>
      </header>

      <section className="game-shell">
        <div className="intro-strip">
          <div>
            <span className="eyebrow">A Ugandan classic, rebuilt for the web</span>
            <h1>Pick. Sow left. Capture across.</h1>
          </div>
          <div className="match-actions">
            <div className="segmented" aria-label="Choose opponent">
              <button
                className={opponent === "ai" ? "selected" : ""}
                onClick={() => startFree("ai")}
              >
                vs Kato AI
              </button>
              <button
                className={opponent === "friend" ? "selected" : ""}
                onClick={() => startFree("friend")}
              >
                2 players
              </button>
            </div>
            <button
              className="stake-button"
              onClick={() => openPaidLobby(opponent)}
            >
              <span>Play a paid demo</span>
              <b>500 UGX / player</b>
            </button>
          </div>
        </div>

        <div className="play-grid">
          <section className="board-zone" aria-label="Sente game board">
            <PlayerBadge
              player="black"
              active={turn === "black" && !winner}
              captures={captures.black}
              subtitle={opponent === "ai" ? "Kato AI" : "Player two"}
            />

            <div className="board-wrap">
              <div className="direction direction--top">
                <span>← sow left</span>
                <i />
              </div>
              <div className="board">
                <div className="board-ridge" aria-hidden="true" />
                {boardRows.map((row, rowIndex) => (
                  <div
                    className={`pit-row pit-row--${row.player} ${
                      rowIndex === 1 ? "pit-row--middle-top" : ""
                    } ${rowIndex === 2 ? "pit-row--middle-bottom" : ""}`}
                    key={`${row.player}-${rowIndex}`}
                  >
                    {row.indexes.map((index) => (
                      <Pit
                        key={`${row.player}-${index}`}
                        seeds={board[row.player][index]}
                        index={index}
                        player={row.player}
                        enabled={
                          turn === row.player &&
                          !winner &&
                          !(opponent === "ai" && row.player === "black") &&
                          available.has(index)
                        }
                        lastLanding={
                          lastLanding?.player === row.player &&
                          lastLanding.index === index
                        }
                        onPlay={(pit) => makeMove(pit, row.player)}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="direction direction--bottom">
                <i />
                <span>← sow left</span>
              </div>
            </div>

            <PlayerBadge
              player="white"
              active={turn === "white" && !winner}
              captures={captures.white}
              subtitle="You · Player one"
            />

            <div className="turn-banner" role="status" aria-live="polite">
              <span
                className={`turn-dot turn-dot--${winner || turn}`}
                aria-hidden="true"
              />
              <div>
                <strong>
                  {winner
                    ? `${PLAYER_LABEL[winner]} wins`
                    : `${PLAYER_LABEL[turn]}'s turn`}
                </strong>
                <p>{status}</p>
              </div>
              <button onClick={() => resetGame()} aria-label="Restart game">
                Restart
              </button>
            </div>
          </section>

          <aside className="game-aside">
            <div className="aside-section aside-section--pot">
              <div className="section-heading">
                <span>Match pot</span>
                <span className="live-label">
                  <i /> {mode === "paid" ? "Demo funded" : "Practice"}
                </span>
              </div>
              <div className="pot-value">
                <b>{mode === "paid" ? "1,000" : "0"}</b>
                <span>UGX</span>
              </div>
              <p>
                {mode === "paid"
                  ? "Winner receives the pot less the provider’s confirmed transaction charges in a live deployment."
                  : "Free play uses the full game with no payment or prize."}
              </p>
            </div>

            <div className="aside-section">
              <div className="section-heading">
                <span>Match notes</span>
                <span>{moveCount} moves</span>
              </div>
              <ol className="move-log">
                {log.map((entry, index) => (
                  <li key={`${entry}-${index}`}>
                    <span>{moveCount - index || "•"}</span>
                    <p>{entry}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="aside-section aside-section--tip">
              <span className="tip-number">01</span>
              <div>
                <strong>First move</strong>
                <p>
                  Ivory must begin from one of the eight pits beside the centre
                  line.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <footer>
        <p>
          Built to demonstrate{" "}
          <a href="https://siliconsavannah.net/" target="_blank" rel="noreferrer">
            Silicon Pay
          </a>{" "}
          mobile-money collections.
        </p>
        <span>Demo only · No live funds are moved</span>
      </footer>

      {showLobby && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal payment-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-title"
          >
            <button
              className="modal-close"
              onClick={() => setShowLobby(false)}
              aria-label="Close payment lobby"
            >
              ×
            </button>
            <span className="eyebrow">Silicon Pay collection demo</span>
            <h2 id="payment-title">Fund the match seats</h2>
            <p className="modal-copy">
              Each player contributes 500 UGX. This build uses a safe demo
              gateway until merchant credentials and payout approval are added.
            </p>

            <label className="phone-field">
              <span>Mobile money number</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))}
                inputMode="tel"
                placeholder="2567XXXXXXXX"
                aria-describedby="phone-help"
              />
              <small id="phone-help">MTN or Airtel · Uganda format</small>
            </label>

            <div className="seat-list">
              {[0, 1].map((seat) => {
                const houseSeat = opponent === "ai" && seat === 1;
                return (
                  <div className="seat" key={seat}>
                    <span
                      className={`player-stone player-stone--${
                        seat === 0 ? "white" : "black"
                      }`}
                    />
                    <div>
                      <strong>
                        {seat === 0
                          ? "Player one"
                          : houseSeat
                          ? "Kato AI · house match"
                          : "Player two"}
                      </strong>
                      <span>500 UGX stake</span>
                    </div>
                    {paidSeats[seat] ? (
                      <span className="paid-check">✓ Ready</span>
                    ) : (
                      <button
                        onClick={() => paySeat(seat)}
                        disabled={payingSeat !== null}
                      >
                        {payingSeat === seat ? "Requesting…" : "Demo pay"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {paymentError && <p className="form-error">{paymentError}</p>}

            <div className="settlement-line">
              <span>Gross pot</span>
              <b>1,000 UGX</b>
              <span>Provider charges</span>
              <b>Confirmed at settlement</b>
            </div>

            <button
              className="primary-button"
              disabled={!paidSeats.every(Boolean)}
              onClick={startPaidDemo}
            >
              Start funded demo
            </button>
            <small className="safety-note">
              No PIN is collected here. A live provider sends the approval
              prompt directly to the payer’s phone.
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
            <span className="eyebrow">The short rules</span>
            <h2 id="rules-title">Keep sowing until you land alone.</h2>
            <ol>
              <li>
                <b>Pick</b>
                <p>
                  Ivory starts. Choose one of the eight inner pits and lift all
                  its seeds.
                </p>
              </li>
              <li>
                <b>Sow left</b>
                <p>
                  Drop one seed into each adjacent pit, moving left around your
                  own sixteen pits.
                </p>
              </li>
              <li>
                <b>Relay</b>
                <p>
                  If your final seed lands with other seeds, pick that pit up
                  and keep sowing.
                </p>
              </li>
              <li>
                <b>Capture</b>
                <p>
                  When the final seed lands alone, capture both rival pits
                  directly opposite that column. Then the turn changes.
                </p>
              </li>
            </ol>
            <button className="primary-button" onClick={() => setShowRules(false)}>
              Back to the board
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
