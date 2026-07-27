"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  PLAYER_COLOUR,
  PLAYER_NAME,
  ROWS,
  innerRow,
  pitKey,
  type PitRef,
  type Player,
} from "./game-engine";
import { Basket, Pit, Rail, ownerForRow } from "./components";
import { Lobby } from "./lobby";
import { SeatPayment } from "./seat-payment";
import { useSoro, type Session } from "./use-soro";
import { levelById } from "./engine/search";

type Theme = "light" | "dark";

const SESSION_KEY = "soro-session";

const subscribeTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: ["data-theme"],
    attributes: true,
  });
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    query.removeEventListener("change", onChange);
  };
};

const readTheme = (): Theme => {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark" || explicit === "light") return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

const serverTheme = (): Theme => "light";

const formatTime = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60
  ).padStart(2, "0")}`;

const noopSubscribe = () => () => {};

type ResultOutcome = "win" | "lose" | "neutral";

function playOutcomeTone(outcome: ResultOutcome) {
  try {
    const context = new AudioContext();
    const notes =
      outcome === "lose"
        ? [392, 311, 247]
        : [523, 659, 784, 1047];

    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const startsAt = context.currentTime + index * 0.13;
      oscillator.type = outcome === "lose" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, startsAt);
      gain.gain.setValueAtTime(0.0001, startsAt);
      gain.gain.exponentialRampToValueAtTime(0.12, startsAt + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + 0.24);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startsAt);
      oscillator.stop(startsAt + 0.25);
    });

    window.setTimeout(() => void context.close(), 1000);
  } catch {
    // Browsers may block audio when the winning move came from another device.
  }
}

/**
 * True only after hydration. Everything below this gate reads the URL and
 * localStorage in lazy initialisers, which is safe because those components
 * never render on the server.
 */
function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

const readJoinCode = (): string | null => {
  const code = new URLSearchParams(window.location.search).get("join");
  return code ? code.toUpperCase() : null;
};

/**
 * Per-tab, not per-browser: sessionStorage keeps a reload on the same seat
 * while letting two tabs of one browser hold the two sides of a match, which
 * is how anyone tests online play on a single machine.
 */
const readSavedSession = (): Session | null => {
  try {
    if (readJoinCode()) return null; // a share link always wins
    const saved = window.sessionStorage.getItem(SESSION_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as Session;
    return parsed.mode === "online" ? parsed : null;
  } catch {
    return null; // a corrupt saved session just means starting from the lobby
  }
};

export default function Home() {
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return <App />;
}

function App() {
  const [joinCode, setJoinCode] = useState<string | null>(readJoinCode);
  const [session, setSession] = useState<Session | null>(readSavedSession);

  const start = useCallback((next: Session) => {
    setSession(next);
    try {
      if (next.mode === "online") {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } else {
        window.sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Persistence is a convenience, not a requirement.
    }
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const leave = useCallback(() => {
    setSession(null);
    setJoinCode(null);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Nothing to clean up.
    }
  }, []);

  return (
    <Shell>
      {session ? (
        <Game session={session} onLeave={leave} />
      ) : (
        <Lobby onStart={start} initialCode={joinCode} />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const [showRules, setShowRules] = useState(false);
  const [showDonate, setShowDonate] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const toggleTheme = () => {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem("soro-theme", next);
    } catch {
      // Private browsing: the choice will not persist.
    }
  };

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("soro-theme");
      if (stored === "dark" || stored === "light") {
        document.documentElement.dataset.theme = stored;
      }
    } catch {
      // The system setting stands.
    }
  }, []);

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="brand-text">
            <b>SORO GAME</b>
          </span>
        </div>
        <div className="topbar-actions">
          <button
            className="ghost-button donate-button"
            onClick={() => setShowDonate(true)}
          >
            Donate
          </button>
          <div className="settings-wrap">
            <button
              className="icon-button"
              onClick={() => setShowSettings((visible) => !visible)}
              aria-expanded={showSettings}
              aria-label="Open settings"
            >
              <span aria-hidden="true">⚙</span>
              <span className="icon-button-label">Settings</span>
            </button>
            {showSettings && (
              <div className="settings-popover">
                <button
                  onClick={() => {
                    toggleTheme();
                    setShowSettings(false);
                  }}
                >
                  {theme === "dark" ? "Use day theme" : "Use night theme"}
                </button>
                <button
                  onClick={() => {
                    setShowRules(true);
                    setShowSettings(false);
                  }}
                >
                  Game rules
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {children}

      <footer>
        <p>
          © 2026{" "}
          <a href="https://tavekconsults.com/" target="_blank" rel="noreferrer">
            Tavek Technologies Ltd
          </a>
          . All rights reserved.
        </p>
        <span>
          SORO celebrates a traditional Lugbara board game and its cultural
          heritage.
        </span>
      </footer>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showDonate && <DonateModal onClose={() => setShowDonate(false)} />}
    </>
  );
}

function Game({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const soro = useSoro(session);

  // Derived rather than stored, so finishing a match cannot race an effect.
  const [dismissedResult, setDismissedResult] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  const announcedWinner = useRef<Player | null>(null);
  const showResult = Boolean(soro.winner) && !dismissedResult;

  const columns = Array.from({ length: 8 }, (_, index) => index + 1);

  const previewFor = (key: string) => {
    const preview = soro.preview;
    if (!preview) return null;
    if (preview.captures.has(key)) return "capture" as const;
    if (preview.landing === key) return "landing" as const;
    if (preview.path.has(key)) return "path" as const;
    return null;
  };

  const seatName = (player: Player): string => {
    if (session.mode !== "online") return PLAYER_NAME[player];
    const seat = soro.remote?.seats.find((entry) => entry.seat === player);
    return seat?.name || "Open seat";
  };

  const seatSub = (player: Player): string => {
    if (session.mode === "computer") {
      const isAi = player !== session.humanSeat;
      return isAi
        ? `${levelById(session.levelId).name} · ${PLAYER_COLOUR[player]}`
        : `You · ${PLAYER_COLOUR[player]}`;
    }
    if (session.mode === "online") {
      return player === session.seat
        ? `You · ${PLAYER_COLOUR[player]}`
        : `${PLAYER_COLOUR[player]} beads`;
    }
    return player === "black" ? "Rows A and B" : "Rows C and D";
  };

  const presenceFor = (player: Player) => {
    if (session.mode !== "online") return undefined;
    const seat = soro.remote?.seats.find((entry) => entry.seat === player);
    if (!seat) return "empty" as const;
    return seat.connected ? ("here" as const) : ("away" as const);
  };

  const aiSeat: Player | null =
    session.mode === "computer"
      ? session.humanSeat === "white"
        ? "black"
        : "white"
      : null;

  const viewerSeat: Player | null =
    session.mode === "computer"
      ? session.humanSeat
      : session.mode === "online"
      ? session.seat
      : null;
  const resultOutcome: ResultOutcome =
    !soro.winner || !viewerSeat
      ? "neutral"
      : soro.winner === viewerSeat
      ? "win"
      : "lose";

  useEffect(() => {
    if (!soro.winner) {
      announcedWinner.current = null;
      return;
    }
    if (!soro.soundOn || announcedWinner.current === soro.winner) return;
    announcedWinner.current = soro.winner;
    playOutcomeTone(resultOutcome);
  }, [resultOutcome, soro.soundOn, soro.winner]);

  const waiting = session.mode === "online" && soro.remote?.status === "waiting";
  const unpaidSeat =
    session.mode === "online" &&
    session.stake > 0 &&
    soro.remote?.seats.find((seat) => seat.seat === session.seat)?.paid === false;

  const modeLabel =
    session.mode === "hotseat"
      ? "Two players · one screen"
      : session.mode === "computer"
      ? `Versus ${levelById(session.levelId).name}`
      : session.stake > 0
      ? `Online · ${session.stake * 2} UGX pot`
      : "Online · free match";

  const coach = soro.winner
    ? {
        title: "Match over",
        body:
          session.mode === "online"
            ? "The result is recorded on the server. Leave the table to start another."
            : "Undo the last move to look again, or start a fresh board.",
      }
    : waiting
    ? {
        title: "Waiting for an opponent",
        body: `Share the code ${session.mode === "online" ? session.code : ""} and the board will start the moment they join.`,
      }
    : soro.preview
    ? {
        title: `Run ends at ${soro.preview.landing}`,
        body: soro.preview.captured
          ? `This run sows ${soro.preview.path.size} beads and captures ${soro.preview.captured} from the highlighted holes.`
          : `This run sows ${soro.preview.path.size} beads and captures nothing.`,
      }
    : soro.firstTurns[soro.turn]
    ? {
        title: `Opening run: row ${innerRow(soro.turn)}`,
        body: `${PLAYER_NAME[soro.turn]}'s first run must begin in row ${innerRow(
          soro.turn
        )}. The pair splits left and right, then the three on the left are lifted.`,
      }
    : soro.lockedSingles
    ? {
        title: "One-bead holes are locked",
        body: "A hole with a single bead cannot be chosen while any of your holes still holds two or more.",
      }
    : {
        title: "Pick a hole",
        body: "Either of your rows is open. Hover a hole to see where the run ends and what it would capture.",
      };

  return (
    <main className="stage">
      <section className="table" aria-label="SORO board">
        <div className="table-bar">
          <span className="mode-pill">{modeLabel}</span>
          {session.mode === "online" && (
            <>
              <span className="code-chip">
                <span className="label">Code</span>
                <b>{session.code}</b>
              </span>
              <span className={`link-state link-state--${soro.connection}`}>
                {soro.connection === "live"
                  ? "Live"
                  : soro.connection === "lost"
                  ? "Reconnecting…"
                  : "Connecting…"}
              </span>
            </>
          )}
          <button className="ghost-button" onClick={onLeave}>
            Leave table
          </button>
        </div>

        <Rail
          player="black"
          label={seatName("black")}
          sublabel={seatSub("black")}
          active={soro.turn === "black" && !soro.winner}
          won={soro.winner === "black"}
          hand={soro.turn === "black" ? soro.hand : 0}
          thinking={soro.thinking && aiSeat === "black"}
          presence={presenceFor("black")}
        />

        <div className="table-body" data-soro-arena>
          <Basket
            player="black"
            count={soro.baskets.black}
          />

          <div className="board-frame">
            <div className="board">
              <div className="board-scale" aria-hidden="true">
                <span />
                {columns.map((column) => (
                  <span key={column}>{column}</span>
                ))}
              </div>

              <div className="board-ridge" aria-hidden="true" />

              {ROWS.map((row) => (
                <div className={`pit-row pit-row--${row}`} key={row}>
                  <span className="row-tag" aria-hidden="true">
                    {row}
                  </span>
                  {columns.map((column) => {
                    const pit: PitRef = { row, column };
                    const key = pitKey(pit);
                    const seeds = soro.board[row][column - 1];
                    return (
                      <Pit
                        key={key}
                        pit={pit}
                        seeds={seeds}
                        enabled={
                          soro.canPlay &&
                          ownerForRow(row) === soro.turn &&
                          soro.legal.has(key)
                        }
                        locked={
                          seeds === 1 &&
                          ownerForRow(row) === soro.turn &&
                          !soro.legal.has(key) &&
                          (!soro.firstTurns[soro.turn] || row === innerRow(soro.turn))
                        }
                        active={soro.activePit === key}
                        landing={soro.lastLanding === key}
                        trail={soro.trailStrength.get(key) ?? 0}
                        preview={previewFor(key)}
                        onSelect={soro.play}
                        onPreview={soro.showPreview}
                        onPreviewEnd={soro.clearPreview}
                      />
                    );
                  })}
                </div>
              ))}

              <div className="board-scale" aria-hidden="true">
                <span />
                {columns.map((column) => (
                  <span key={column}>{column}</span>
                ))}
              </div>
            </div>
          </div>

          <Basket
            player="white"
            count={soro.baskets.white}
          />

          <div className="flying-bead" data-soro-bead aria-hidden="true" />
        </div>

        <Rail
          player="white"
          label={seatName("white")}
          sublabel={seatSub("white")}
          active={soro.turn === "white" && !soro.winner}
          won={soro.winner === "white"}
          hand={soro.turn === "white" ? soro.hand : 0}
          thinking={soro.thinking && aiSeat === "white"}
          presence={presenceFor("white")}
        />

        <div className="status">
          <div className="status-text" role="status" aria-live="polite">
            <strong>
              {soro.winner
                ? `${seatName(soro.winner)} wins`
                : waiting
                ? "Waiting for an opponent"
                : soro.thinking
                ? "The opponent is thinking"
                : soro.animating
                ? `${PLAYER_NAME[soro.turn]} is sowing`
                : `${PLAYER_NAME[soro.turn]}'s move`}
            </strong>
            <p>{soro.phase}</p>
          </div>
          <div className="status-controls">
            <details className="game-settings">
              <summary className="ghost-button">
                <span aria-hidden="true">⚙</span> Settings
              </summary>
              <div className="game-settings-popover">
                <label htmlFor="speed">
                  <span className="label">Move pace</span>
                  <select
                    id="speed"
                    value={soro.speed}
                    onChange={(event) =>
                      soro.setSpeed(event.target.value as "natural" | "quick")
                    }
                    disabled={soro.animating}
                  >
                    <option value="natural">Natural</option>
                    <option value="quick">Quick</option>
                  </select>
                </label>
                <button
                  className="settings-option"
                  aria-pressed={soro.previewOn}
                  onClick={() => {
                    soro.setPreviewOn(!soro.previewOn);
                    soro.clearPreview();
                  }}
                >
                  Move preview
                  <span>{soro.previewOn ? "On" : "Off"}</span>
                </button>
                <button
                  className="settings-option"
                  aria-pressed={soro.soundOn}
                  onClick={() => soro.setSoundOn(!soro.soundOn)}
                >
                  Sound
                  <span>{soro.soundOn ? "On" : "Off"}</span>
                </button>
              </div>
            </details>
            {session.mode !== "online" && (
              <button
                className="ghost-button"
                onClick={soro.undo}
                disabled={soro.animating || soro.undoDepth === 0}
              >
                Undo
              </button>
            )}
            <button
              className="ghost-button ghost-button--alarm"
              onClick={soro.resign}
              disabled={soro.animating || Boolean(soro.winner) || waiting}
            >
              Resign
            </button>
            {session.mode !== "online" && (
              <button className="ghost-button" onClick={soro.restart}>
                New board
              </button>
            )}
          </div>
        </div>

        {soro.error && <p className="form-error">{soro.error}</p>}
      </section>

      <aside
        className={`dashboard ${showDashboard ? "dashboard--open" : ""}`}
      >
        <button
          className="dashboard-summary"
          onClick={() => setShowDashboard((visible) => !visible)}
          aria-expanded={showDashboard}
        >
          <span>
            <b>Match details</b>
            <small>
              {soro.stats.moves} moves, {formatTime(soro.elapsed)}
            </small>
          </span>
          <span aria-hidden="true">{showDashboard ? "−" : "+"}</span>
        </button>
        <div className="dashboard-content">
        <section className="panel panel--turn">
          <div className="panel-head">
            <span className="label">Match</span>
            <span>{session.mode === "online" && session.stake ? `${session.stake * 2} UGX` : "Free"}</span>
          </div>
          <div className="turn-line">
            <span
              className={`bead-swatch bead-swatch--${soro.winner ?? soro.turn}`}
              aria-hidden="true"
            />
            <span>
              <strong>{seatName(soro.winner ?? soro.turn)}</strong>
              <small>
                {soro.winner
                  ? "wins the match"
                  : `${PLAYER_NAME[soro.turn]}'s move`}
              </small>
            </span>
          </div>
          <span className="label">Beads in play</span>
          <div className="census-bar" aria-hidden="true">
            <i style={{ flexGrow: Math.max(soro.beadsInPlay.black, 0.4) }} />
            <i style={{ flexGrow: Math.max(soro.beadsInPlay.white, 0.4) }} />
          </div>
          <div className="census-legend">
            <span>
              <b>{soro.beadsInPlay.black}</b> {PLAYER_NAME.black}
            </span>
            <span>
              {PLAYER_NAME.white} <b>{soro.beadsInPlay.white}</b>
            </span>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="label">Match stats</span>
            <time>{formatTime(soro.elapsed)}</time>
          </div>
          <div className="stat-grid">
            <div>
              <b>{soro.stats.moves}</b>
              <span>moves played</span>
            </div>
            <div>
              <b>{soro.stats.captures}</b>
              <span>capturing runs</span>
            </div>
            <div>
              <b>{soro.stats.longestRun}</b>
              <span>longest run</span>
            </div>
            <div>
              <b>{soro.stats.relays}</b>
              <span>relays</span>
            </div>
          </div>
        </section>

        <section className="panel panel--log">
          <div className="panel-head">
            <span className="label">Run history</span>
            <span>latest first</span>
          </div>
          {soro.log.length === 0 ? (
            <p className="log-empty">
              No runs yet. Every hole starts with two beads.
            </p>
          ) : (
            <ol className="log">
              {soro.log.map((entry, index) => (
                <li key={`${entry.from}-${entry.to}-${soro.log.length - index}`}>
                  <span className="log-index">{soro.log.length - index}</span>
                  <div className="log-body">
                    <div className="log-move">
                      <span
                        className={`bead-swatch bead-swatch--${entry.player}`}
                        aria-hidden="true"
                      />
                      <code>
                        {entry.from} → {entry.to}
                      </code>
                      {entry.captured > 0 && (
                        <span className="log-capture">+{entry.captured}</span>
                      )}
                    </div>
                    <p className="log-note">{entry.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="panel panel--coach">
          <span className="label">What now</span>
          <strong>{coach.title}</strong>
          <p>{coach.body}</p>
        </section>
        </div>
      </aside>

      {unpaidSeat && session.mode === "online" && (
        <SeatPayment
          matchId={session.matchId}
          token={session.token}
          seat={session.seat}
          stake={session.stake}
          onLeave={onLeave}
        />
      )}

      {soro.winner && showResult && (
        <div
          className={`result result--${resultOutcome}`}
          role="presentation"
        >
          <section
            className="result-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="result-title"
          >
            <button
              className="result-close"
              onClick={() => setDismissedResult(true)}
              aria-label="Close result and view the final board"
            >
              ×
            </button>
            <div className="result-crown">
              <span className="result-emblem" aria-hidden="true">
                {resultOutcome === "lose" ? "○" : "★"}
              </span>
              <span
                className={`bead-swatch bead-swatch--${soro.winner}`}
                aria-hidden="true"
              />
              <h2 id="result-title">
                {resultOutcome === "win"
                  ? "You Win"
                  : resultOutcome === "lose"
                  ? "You Lose"
                  : `${PLAYER_NAME[soro.winner]} Wins`}
              </h2>
              <p>{soro.phase}</p>
            </div>
            <div className="result-body">
              <div className="result-figures">
                <div>
                  <b>{soro.baskets[soro.winner]}</b>
                  <span>captured</span>
                </div>
                <div>
                  <b>{soro.stats.moves}</b>
                  <span>moves</span>
                </div>
                <div>
                  <b>{formatTime(soro.elapsed)}</b>
                  <span>duration</span>
                </div>
              </div>
              {session.mode === "online" && session.stake > 0 && (
                <div className="result-payout">
                  Winner settlement
                  <b>{(session.stake * 2).toLocaleString()} UGX</b>
                  less confirmed provider charges
                </div>
              )}
              {session.mode !== "online" && (
                <button
                  className="primary-button"
                  onClick={() => {
                    soro.restart();
                    setDismissedResult(false);
                  }}
                >
                  Play again
                </button>
              )}
              <button
                className="primary-button primary-button--ghost"
                onClick={() => setDismissedResult(true)}
              >
                Look at the final board
              </button>
              <button
                className="result-exit"
                onClick={onLeave}
              >
                Exit game
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal rules-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
      >
        <button className="modal-close" onClick={onClose} aria-label="Close rules">
          ×
        </button>
        <span className="label">Rules reconstructed from your runs</span>
        <h2 id="rules-title">Follow the left of the player.</h2>
        <ol>
          <li>
            <b>Set</b>
            <p>
              Two players use 32 holes, A1 through D8. Every hole begins with
              two beads. Black owns rows A and B. White owns rows C and D.
            </p>
          </li>
          <li>
            <b>Start</b>
            <p>
              White&apos;s first run begins from row C; Black&apos;s first run
              begins from row B. After that, a player may begin from either of
              their two rows.
            </p>
          </li>
          <li>
            <b>Open</b>
            <p>
              On each player&apos;s first run, their original pair splits to the
              two adjacent holes; the three on their left are lifted to continue.
            </p>
          </li>
          <li>
            <b>Choose</b>
            <p>
              Choose a non-empty hole. A hole with one bead cannot be chosen while
              any of that player&apos;s holes contains two or more beads. One-bead
              holes unlock when only singles remain.
            </p>
          </li>
          <li>
            <b>Relay</b>
            <p>
              Sow one bead at a time along that player&apos;s left-hand route. If
              the final bead joins other beads, lift the whole hole and continue.
            </p>
          </li>
          <li>
            <b>Capture</b>
            <p>
              A run stops when its final bead lands in an empty hole. If that hole
              is in the inner row, first check the opponent&apos;s inner hole in
              the same column. Only when it contains beads may both opposing holes
              be captured. If it is empty, nothing in that column is captured.
              Outer-row stops do not capture.
            </p>
          </li>
          <li>
            <b>Win</b>
            <p>
              The match ends when a player has no beads left in either row, or
              when a player resigns. The other player wins.
            </p>
          </li>
        </ol>
        <button className="primary-button" onClick={onClose}>
          Return to the board
        </button>
      </section>
    </div>
  );
}

function DonateModal({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const number = "+256768145805";

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(number);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal donate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="donate-title"
      >
        <button
          className="modal-close"
          onClick={onClose}
          aria-label="Close donation"
        >
          ×
        </button>
        <span className="label">Support SORO</span>
        <h2 id="donate-title">Help the game keep growing.</h2>
        <p className="modal-copy">
          Send any amount by Mobile Money to the number below. Thank you for
          supporting this Lugbara game.
        </p>
        <label className="donate-number">
          <span className="label">Mobile Money number</span>
          <input readOnly value="+256 768 145 805" onFocus={(event) => event.target.select()} />
        </label>
        <button className="primary-button" onClick={copyNumber}>
          {copied ? "Number copied" : "Copy number"}
        </button>
        <a
          className="primary-button primary-button--ghost donate-call"
          href={`tel:${number}`}
        >
          Open phone
        </a>
      </section>
    </div>
  );
}
