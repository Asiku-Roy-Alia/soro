"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  PLAYER_COLOUR,
  PLAYER_NAME,
  ROWS,
  applyStep,
  createBoard,
  innerRow,
  legalStarts,
  ownedRows,
  pitKey,
  planMove,
  totalForPlayer,
  type Board,
  type PitRef,
  type Player,
  type RowName,
} from "./game-engine";

type MatchMode = "free" | "paid";
type Winner = Player | null;
type SeatStatus = "idle" | "requesting" | "pending" | "paid";
type Speed = "natural" | "quick";
type Theme = "light" | "dark";

type MatchStats = {
  moves: number;
  beadsSown: number;
  relays: number;
  captures: number;
  longestRun: number;
};

type LogEntry = {
  player: Player;
  from: string;
  to: string;
  sown: number;
  captured: number;
  note: string;
};

type Preview = {
  path: Set<string>;
  landing: string;
  captures: Set<string>;
  captured: number;
};

type Snapshot = {
  board: Board;
  turn: Player;
  firstTurns: Record<Player, boolean>;
  baskets: Record<Player, number>;
  stats: MatchStats;
  log: LogEntry[];
  phase: string;
};

const EMPTY_STATS: MatchStats = {
  moves: 0,
  beadsSown: 0,
  relays: 0,
  captures: 0,
  longestRun: 0,
};

const STAKE = 500;

const otherPlayer = (player: Player): Player =>
  player === "white" ? "black" : "white";

const ownerForRow = (row: RowName): Player =>
  row === "A" || row === "B" ? "black" : "white";

// Row A and C are sown right-to-left; B and D left-to-right.
const ROW_ARROW: Record<RowName, string> = { A: "←", B: "→", C: "←", D: "→" };

const ROUTE: Record<Player, string> = {
  black: "B1→B8 · A8→A1",
  white: "C8→C1 · D1→D8",
};

const formatTime = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60
  ).padStart(2, "0")}`;

const wait = (milliseconds: number) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

/**
 * Phyllotaxis packing: beads spiral outward from the centre of the hole, so a
 * pit with three beads reads differently from one with eleven. The old fixed
 * nth-child positions capped out at ten and every count above that looked the
 * same.
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function beadSlots(count: number) {
  const spread = Math.max(count, 6);
  return Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt((index + 0.5) / spread) * 29;
    const angle = index * GOLDEN_ANGLE;
    return {
      x: 50 + radius * Math.cos(angle),
      y: 46 + radius * Math.sin(angle),
      rot: (index * 61) % 360,
    };
  });
}

const beadSize = (count: number) =>
  count > 10 ? "19%" : count > 6 ? "23%" : "27%";

/**
 * The theme is owned by CSS: prefers-color-scheme decides unless <html> carries
 * an explicit data-theme. React only reads that state so the toggle can label
 * itself correctly; it never drives the paint.
 */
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
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

const serverTheme = (): Theme => "light";

function Pit({
  pit,
  seeds,
  enabled,
  locked,
  active,
  landing,
  trail,
  preview,
  registerNode,
  onSelect,
  onPreview,
  onPreviewEnd,
}: {
  pit: PitRef;
  seeds: number;
  enabled: boolean;
  locked: boolean;
  active: boolean;
  landing: boolean;
  trail: number;
  preview: "path" | "landing" | "capture" | null;
  registerNode: (key: string, node: HTMLButtonElement | null) => void;
  onSelect: (pit: PitRef) => void;
  onPreview: (pit: PitRef) => void;
  onPreviewEnd: () => void;
}) {
  const owner = ownerForRow(pit.row);
  const key = pitKey(pit);
  const visible = Math.min(seeds, 14);

  const classes = [
    "pit",
    `pit--${owner}`,
    seeds === 0 ? "pit--empty" : "",
    enabled ? "pit--enabled" : "",
    locked ? "pit--locked" : "",
    active ? "pit--active" : "",
    landing ? "pit--landing" : "",
    trail > 0 ? "pit--trail" : "",
    preview ? `pit--preview-${preview}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={(node) => registerNode(key, node)}
      className={classes}
      style={
        {
          "--trail": trail,
          "--bead-size": beadSize(visible),
        } as React.CSSProperties
      }
      disabled={!enabled}
      onClick={() => onSelect(pit)}
      onPointerEnter={() => onPreview(pit)}
      onPointerLeave={onPreviewEnd}
      onFocus={() => onPreview(pit)}
      onBlur={onPreviewEnd}
      title={key}
      aria-label={`${key}, ${seeds} bead${seeds === 1 ? "" : "s"}${
        enabled ? ", playable" : ""
      }${locked ? ", locked while a hole with two or more beads remains" : ""}`}
      data-testid={`pit-${key}`}
    >
      <span className="bead-bed" aria-hidden="true">
        {beadSlots(visible).map((slot, index) => (
          <i
            key={index}
            style={
              {
                "--x": `${slot.x}%`,
                "--y": `${slot.y}%`,
                "--rot": `${slot.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))}
      </span>
      <span className="bead-count" aria-hidden="true">
        {seeds}
      </span>
      {locked && (
        <span className="pit-lock" aria-hidden="true">
          ✕
        </span>
      )}
    </button>
  );
}

function Basket({
  player,
  count,
  registerNode,
}: {
  player: Player;
  count: number;
  registerNode: (player: Player, node: HTMLDivElement | null) => void;
}) {
  // A basket holds the beads its owner has taken — i.e. the opponent's colour.
  return (
    <div className={`basket basket--${player}`}>
      <div className="basket-head">
        <span className="label">{PLAYER_NAME[player]}</span>
        <b>{count}</b>
      </div>
      <div
        className="basket-trough"
        ref={(node) => registerNode(player, node)}
        role="img"
        aria-label={`${PLAYER_NAME[player]} has captured ${count} beads`}
      >
        {count === 0 ? (
          <span className="basket-empty">empty</span>
        ) : (
          <span className="basket-beads" aria-hidden="true">
            {Array.from({ length: Math.min(count, 40) }).map((_, index) => (
              <i key={index} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

function Rail({
  player,
  active,
  won,
  hand,
}: {
  player: Player;
  active: boolean;
  won: boolean;
  hand: number;
}) {
  return (
    <div
      className={`rail rail--${player} ${active ? "rail--active" : ""} ${
        won ? "rail--won" : ""
      }`}
    >
      <span className={`bead-swatch bead-swatch--${player}`} aria-hidden="true" />
      <span className="rail-identity">
        <strong>{PLAYER_NAME[player]}</strong>
        <span>{PLAYER_COLOUR[player]} beads</span>
      </span>
      <span className="rail-route">{ROUTE[player]}</span>
      {won ? (
        <span className="rail-state rail-state--won">Winner</span>
      ) : hand > 0 ? (
        <span className="rail-state rail-state--hand">{hand} in hand</span>
      ) : active ? (
        <span className="rail-state rail-state--move">To move</span>
      ) : (
        <span className="rail-state rail-state--wait">Waiting</span>
      )}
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
  const [log, setLog] = useState<LogEntry[]>([]);
  const [mode, setMode] = useState<MatchMode>("free");
  const [animating, setAnimating] = useState(false);
  const [activePit, setActivePit] = useState<string | null>(null);
  const [lastLanding, setLastLanding] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [hand, setHand] = useState(0);
  const [phase, setPhase] = useState(
    "Player B opens the match from any hole in row C."
  );
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewOn, setPreviewOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [speed, setSpeed] = useState<Speed>("natural");
  const [showRules, setShowRules] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [phones, setPhones] = useState(["256", "256"]);
  const [seatStatus, setSeatStatus] = useState<SeatStatus[]>(["idle", "idle"]);
  const [paymentError, setPaymentError] = useState("");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const animationToken = useRef(0);
  const audioContext = useRef<AudioContext | null>(null);
  const arenaRef = useRef<HTMLDivElement>(null);
  const beadRef = useRef<HTMLDivElement>(null);
  const pitNodes = useRef(new Map<string, HTMLButtonElement>());
  const basketNodes = useRef(new Map<Player, HTMLDivElement>());

  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);

  const toggleTheme = useCallback(() => {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem("soro-theme", next);
    } catch {
      // Private browsing: the choice simply will not persist.
    }
  }, []);

  // Restore a previously chosen theme. Writes only to the DOM, so the
  // subscription above is what re-renders the toggle label.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("soro-theme");
      if (stored === "dark" || stored === "light") {
        document.documentElement.dataset.theme = stored;
      }
    } catch {
      // No stored preference is available; the system setting stands.
    }
  }, []);

  useEffect(() => {
    if (winner) return;
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - startedAt) / 1000)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [startedAt, winner]);

  const registerPit = useCallback((key: string, node: HTMLButtonElement | null) => {
    if (node) pitNodes.current.set(key, node);
    else pitNodes.current.delete(key);
  }, []);

  const registerBasket = useCallback(
    (player: Player, node: HTMLDivElement | null) => {
      if (node) basketNodes.current.set(player, node);
      else basketNodes.current.delete(player);
    },
    []
  );

  const legal = useMemo(
    () => new Set(legalStarts(board, turn, firstTurns[turn]).map(pitKey)),
    [board, firstTurns, turn]
  );

  const trailStrength = useMemo(() => {
    const map = new Map<string, number>();
    const length = trail.length;
    trail.forEach((key, index) => {
      map.set(key, length <= 1 ? 1 : 0.22 + 0.78 * (index / (length - 1)));
    });
    return map;
  }, [trail]);

  const beadsInPlay = useMemo(
    () => ({
      black: totalForPlayer(board, "black"),
      white: totalForPlayer(board, "white"),
    }),
    [board]
  );

  const timing =
    speed === "natural"
      ? { pickup: 520, drop: 380, capture: 190 }
      : { pickup: 200, drop: 130, capture: 80 };

  const reducedMotion = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Centre of an element in the arena's coordinate space. */
  const centreOf = useCallback((node: Element | undefined | null) => {
    const arena = arenaRef.current;
    if (!node || !arena) return null;
    const box = node.getBoundingClientRect();
    const frame = arena.getBoundingClientRect();
    return {
      x: box.left - frame.left + box.width / 2,
      y: box.top - frame.top + box.height / 2,
    };
  }, []);

  const placeBead = useCallback(
    (
      from: { x: number; y: number } | null,
      to: { x: number; y: number } | null,
      duration: number,
      colour: Player
    ) => {
      const bead = beadRef.current;
      if (!bead || !from || !to || reducedMotion()) return;
      bead.className = `flying-bead flying-bead--${colour}`;
      bead.style.transition = "none";
      bead.style.opacity = "1";
      bead.style.transform = `translate(${from.x}px, ${from.y}px) translate(-50%, -50%)`;
      void bead.offsetWidth; // commit the start frame before transitioning
      bead.style.transition = `transform ${duration}ms cubic-bezier(0.34, 0.78, 0.36, 1)`;
      bead.style.transform = `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)`;
    },
    []
  );

  const hideBead = useCallback(() => {
    const bead = beadRef.current;
    if (bead) bead.style.opacity = "0";
  }, []);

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
        gain.gain.setValueAtTime(
          kind === "drop" ? 0.045 : 0.065,
          context.currentTime
        );
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          context.currentTime + (kind === "capture" ? 0.18 : 0.1)
        );
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + (kind === "capture" ? 0.18 : 0.1));
      } catch {
        setSoundOn(false);
      }
    },
    [soundOn]
  );

  const resetGame = useCallback(
    (nextMode: MatchMode = mode) => {
      animationToken.current += 1;
      hideBead();
      setBoard(createBoard());
      setTurn("white");
      setFirstTurns({ black: true, white: true });
      setBaskets({ black: 0, white: 0 });
      setWinner(null);
      setShowResult(false);
      setStats(EMPTY_STATS);
      setLog([]);
      setUndoStack([]);
      setMode(nextMode);
      setAnimating(false);
      setActivePit(null);
      setLastLanding(null);
      setTrail([]);
      setPreview(null);
      setHand(0);
      setPhase("Player B opens the match from any hole in row C.");
      setStartedAt(Date.now());
      setElapsed(0);
    },
    [hideBead, mode]
  );

  const showPreviewFor = useCallback(
    (pit: PitRef) => {
      if (!previewOn || animating || winner || !legal.has(pitKey(pit))) return;
      try {
        const plan = planMove(board, turn, pit, firstTurns[turn]);
        setPreview({
          path: new Set(
            plan.steps
              .filter((step) => step.kind === "drop")
              .map((step) => pitKey(step.pit))
          ),
          landing: pitKey(plan.landing),
          captures: new Set(plan.capturePits.map(pitKey)),
          captured: plan.captured,
        });
      } catch {
        setPreview(null);
      }
    },
    [animating, board, firstTurns, legal, previewOn, turn, winner]
  );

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

      setUndoStack((current) =>
        [
          { board, turn, firstTurns, baskets, stats, log, phase },
          ...current,
        ].slice(0, 30)
      );

      setPreview(null);
      setAnimating(true);
      setLastLanding(null);
      setTrail([]);
      setPhase(`${PLAYER_NAME[player]} lifts ${pitKey(start)}.`);

      // Where the current handful is being carried from.
      let origin = pitKey(start);

      for (const step of plan.steps) {
        if (animationToken.current !== token) return;
        const key = pitKey(step.pit);

        if (step.kind === "pickup") {
          setActivePit(key);
          setBoard((current) => applyStep(current, step));
          setHand(step.count);
          origin = key;
          setPhase(
            step.reason === "start"
              ? `${PLAYER_NAME[player]} lifts ${step.count} from ${key}.`
              : `${key} holds ${step.count}. Lift them and carry on.`
          );
          playSound("pickup");
          await wait(timing.pickup);
        } else if (step.kind === "drop") {
          setPhase(`One bead into ${key}.`);
          placeBead(
            centreOf(pitNodes.current.get(origin)),
            centreOf(pitNodes.current.get(key)),
            timing.drop,
            player === "black" ? "black" : "white"
          );
          await wait(timing.drop);
          if (animationToken.current !== token) return;
          hideBead();
          setBoard((current) => applyStep(current, step));
          setHand((count) => Math.max(0, count - 1));
          setTrail((current) => [...current, key]);
          setActivePit(key);
          playSound("drop");
          await wait(Math.round(timing.drop * 0.22));
        } else {
          setActivePit(key);
          setPhase(`${PLAYER_NAME[player]} takes a bead from ${key}.`);
          placeBead(
            centreOf(pitNodes.current.get(key)),
            centreOf(basketNodes.current.get(player)),
            timing.capture,
            otherPlayer(player)
          );
          await wait(timing.capture);
          if (animationToken.current !== token) return;
          hideBead();
          setBoard((current) => applyStep(current, step));
          setBaskets((current) => ({
            ...current,
            [player]: current[player] + 1,
          }));
          playSound("capture");
        }
      }

      if (animationToken.current !== token) return;
      hideBead();

      const next = otherPlayer(player);
      const resultWinner: Winner =
        totalForPlayer(plan.board, next) === 0 ? player : null;

      const note = plan.captured
        ? `${plan.captured} beads taken from column ${plan.landing.column}.`
        : plan.captureBlocked && plan.captureGate
        ? `${pitKey(plan.captureGate)} is empty, so that column is protected.`
        : plan.landing.row === innerRow(player)
        ? "Nothing opposite to take."
        : "Ended in the outer row — no capture.";

      setBoard(plan.board);
      setBaskets(nextBaskets);
      setFirstTurns((current) => ({ ...current, [player]: false }));
      setLastLanding(pitKey(plan.landing));
      setActivePit(null);
      setTrail([]);
      setHand(0);
      setStats((current) => ({
        moves: current.moves + 1,
        beadsSown: current.beadsSown + plan.sownCount,
        relays: current.relays + plan.relayCount,
        captures: current.captures + (plan.captured > 0 ? 1 : 0),
        longestRun: Math.max(current.longestRun, plan.sownCount),
      }));
      setLog((current) =>
        [
          {
            player,
            from: pitKey(start),
            to: pitKey(plan.landing),
            sown: plan.sownCount,
            captured: plan.captured,
            note,
          },
          ...current,
        ].slice(0, 40)
      );

      if (resultWinner) {
        setWinner(resultWinner);
        setShowResult(true);
        setPhase(
          `${PLAYER_NAME[resultWinner]} wins — ${PLAYER_NAME[next]} has no beads left.`
        );
      } else {
        setTurn(next);
        const opening = firstTurns[next]
          ? `row ${innerRow(next)} for their opening run`
          : "either of their rows";
        setPhase(`${note} ${PLAYER_NAME[next]} plays from ${opening}.`);
        playSound("turn");
      }

      setAnimating(false);
    },
    [
      animating,
      baskets,
      board,
      centreOf,
      firstTurns,
      hideBead,
      legal,
      log,
      phase,
      placeBead,
      playSound,
      stats,
      timing.capture,
      timing.drop,
      timing.pickup,
      turn,
      winner,
    ]
  );

  const undoMove = useCallback(() => {
    if (animating || undoStack.length === 0) return;
    const [previous, ...rest] = undoStack;
    animationToken.current += 1;
    hideBead();
    setBoard(previous.board);
    setTurn(previous.turn);
    setFirstTurns(previous.firstTurns);
    setBaskets(previous.baskets);
    setStats(previous.stats);
    setLog(previous.log);
    setPhase(previous.phase);
    setUndoStack(rest);
    setWinner(null);
    setShowResult(false);
    setLastLanding(null);
    setTrail([]);
    setPreview(null);
    setHand(0);
  }, [animating, hideBead, undoStack]);

  const resignCurrentPlayer = useCallback(() => {
    if (animating || winner) return;
    const resigned = turn;
    const victor = otherPlayer(resigned);
    animationToken.current += 1;
    hideBead();
    setWinner(victor);
    setShowResult(true);
    setActivePit(null);
    setHand(0);
    setPhase(`${PLAYER_NAME[resigned]} resigned. ${PLAYER_NAME[victor]} wins.`);
    setLog((current) =>
      [
        {
          player: resigned,
          from: "—",
          to: "—",
          sown: 0,
          captured: 0,
          note: "Resigned.",
        },
        ...current,
      ].slice(0, 40)
    );
  }, [animating, hideBead, turn, winner]);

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
          amount: STAKE,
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
        error instanceof Error
          ? error.message
          : "Payment could not be completed."
      );
    }
  }

  function startPaidMatch() {
    if (!seatStatus.every((status) => status === "paid")) return;
    resetGame("paid");
    setShowPayment(false);
  }

  const columns = Array.from({ length: 8 }, (_, index) => index + 1);
  const seatsFunded = seatStatus.every((status) => status === "paid");

  const previewFor = (key: string): "path" | "landing" | "capture" | null => {
    if (!preview) return null;
    if (preview.captures.has(key)) return "capture";
    if (preview.landing === key) return "landing";
    if (preview.path.has(key)) return "path";
    return null;
  };

  const lockedSingles = ownedRows(turn).some((row) =>
    board[row].some(
      (seeds, index) => seeds === 1 && !legal.has(pitKey({ row, column: index + 1 }))
    )
  );

  const coach = winner
    ? {
        title: "Match over",
        body: `${PLAYER_NAME[winner]} takes it. Undo the last move to look again, or start a fresh board.`,
      }
    : preview
    ? {
        title: `Run ends at ${preview.landing}`,
        body: preview.captured
          ? `This run sows ${preview.path.size} beads and captures ${preview.captured} from the highlighted holes.`
          : `This run sows ${preview.path.size} beads and captures nothing.`,
      }
    : firstTurns[turn]
    ? {
        title: `Opening run — row ${innerRow(turn)}`,
        body: `${PLAYER_NAME[turn]}'s first run must begin in row ${innerRow(
          turn
        )}. The pair splits left and right, then the three on the left are lifted.`,
      }
    : lockedSingles
    ? {
        title: "One-bead holes are locked",
        body: "A hole with a single bead cannot be chosen while any of your holes still holds two or more. They unlock when only singles remain.",
      }
    : {
        title: "Pick a hole",
        body: "Either of your rows is open now. Hover a hole to see where the run ends and what it would capture.",
      };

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
            <b>SORO</b>
            <span>Traditional Lugbara board game</span>
          </span>
        </div>
        <div className="topbar-actions">
          <button
            className="ghost-button"
            aria-pressed={previewOn}
            onClick={() => {
              setPreviewOn((value) => !value);
              setPreview(null);
            }}
          >
            Move preview
          </button>
          <button
            className="ghost-button"
            aria-pressed={soundOn}
            onClick={() => setSoundOn((value) => !value)}
          >
            {soundOn ? "Sound on" : "Sound off"}
          </button>
          <button
            className="ghost-button"
            onClick={toggleTheme}
            aria-label={
              theme === "dark" ? "Switch to day table" : "Switch to night table"
            }
          >
            {theme === "dark" ? "Day" : "Night"}
          </button>
          <button className="ghost-button" onClick={() => setShowRules(true)}>
            Rules
          </button>
          <span className={`mode-pill mode-pill--${mode}`}>
            {mode === "free" ? "Free match" : `Staked · ${STAKE * 2} UGX pot`}
          </span>
        </div>
      </header>

      <main className="stage">
        <section className="table" aria-label="SORO board">
          <Rail
            player="black"
            active={turn === "black" && !winner}
            won={winner === "black"}
            hand={turn === "black" ? hand : 0}
          />

          <div className="table-body" ref={arenaRef}>
            <Basket
              player="black"
              count={baskets.black}
              registerNode={registerBasket}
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
                      <em>{ROW_ARROW[row]}</em>
                    </span>
                    {columns.map((column) => {
                      const pit: PitRef = { row, column };
                      const key = pitKey(pit);
                      const seeds = board[row][column - 1];
                      return (
                        <Pit
                          key={key}
                          pit={pit}
                          seeds={seeds}
                          enabled={
                            !animating &&
                            !winner &&
                            ownerForRow(row) === turn &&
                            legal.has(key)
                          }
                          locked={
                            seeds === 1 &&
                            ownerForRow(row) === turn &&
                            !legal.has(key) &&
                            (!firstTurns[turn] || row === innerRow(turn))
                          }
                          active={activePit === key}
                          landing={lastLanding === key}
                          trail={trailStrength.get(key) ?? 0}
                          preview={previewFor(key)}
                          registerNode={registerPit}
                          onSelect={runMove}
                          onPreview={showPreviewFor}
                          onPreviewEnd={() => setPreview(null)}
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
              count={baskets.white}
              registerNode={registerBasket}
            />

            <div className="flying-bead" ref={beadRef} aria-hidden="true" />
          </div>

          <Rail
            player="white"
            active={turn === "white" && !winner}
            won={winner === "white"}
            hand={turn === "white" ? hand : 0}
          />

          <div className="status">
            <div className="status-text" role="status" aria-live="polite">
              <strong>
                {winner
                  ? `${PLAYER_NAME[winner]} wins`
                  : animating
                  ? `${PLAYER_NAME[turn]} is sowing`
                  : `${PLAYER_NAME[turn]} to move`}
              </strong>
              <p>{phase}</p>
            </div>
            <div className="status-controls">
              <label className="label" htmlFor="speed">
                Pace
              </label>
              <select
                id="speed"
                value={speed}
                onChange={(event) => setSpeed(event.target.value as Speed)}
                disabled={animating}
              >
                <option value="natural">Natural</option>
                <option value="quick">Quick</option>
              </select>
              <button
                className="ghost-button"
                onClick={undoMove}
                disabled={animating || undoStack.length === 0}
              >
                Undo
              </button>
              <button
                className="ghost-button ghost-button--alarm"
                onClick={resignCurrentPlayer}
                disabled={animating || Boolean(winner)}
              >
                Resign
              </button>
              <button className="ghost-button" onClick={() => resetGame()}>
                New board
              </button>
            </div>
          </div>
        </section>

        <aside className="dashboard">
          <section className="panel panel--turn">
            <div className="panel-head">
              <span className="label">Match</span>
              <span>{mode === "free" ? "Free" : `${STAKE * 2} UGX`}</span>
            </div>
            <div className="turn-line">
              <span
                className={`bead-swatch bead-swatch--${winner ?? turn}`}
                aria-hidden="true"
              />
              <span>
                <strong>{PLAYER_NAME[winner ?? turn]}</strong>
                <small>{winner ? "wins the match" : "to move"}</small>
              </span>
            </div>
            <span className="label">Beads in play</span>
            <div className="census-bar" aria-hidden="true">
              <i style={{ flexGrow: Math.max(beadsInPlay.black, 0.4) }} />
              <i style={{ flexGrow: Math.max(beadsInPlay.white, 0.4) }} />
            </div>
            <div className="census-legend">
              <span>
                <b>{beadsInPlay.black}</b> Player A
              </span>
              <span>
                Player B <b>{beadsInPlay.white}</b>
              </span>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="label">Match stats</span>
              <time>{formatTime(elapsed)}</time>
            </div>
            <div className="stat-grid">
              <div>
                <b>{stats.moves}</b>
                <span>moves played</span>
              </div>
              <div>
                <b>{stats.captures}</b>
                <span>capturing runs</span>
              </div>
              <div>
                <b>{stats.longestRun}</b>
                <span>longest run</span>
              </div>
              <div>
                <b>{stats.relays}</b>
                <span>relays</span>
              </div>
            </div>
          </section>

          <section className="panel panel--log">
            <div className="panel-head">
              <span className="label">Run history</span>
              <span>latest first</span>
            </div>
            {log.length === 0 ? (
              <p className="log-empty">
                No runs yet. Every hole starts with two beads.
              </p>
            ) : (
              <ol className="log">
                {log.map((entry, index) => (
                  <li key={`${entry.from}-${entry.to}-${log.length - index}`}>
                    <span className="log-index">{log.length - index}</span>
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

          <button className="primary-button" onClick={openPaidMatch}>
            Play for {STAKE} UGX each
          </button>
        </aside>
      </main>

      <footer>
        <p>SORO · A traditional Lugbara game · Built for self-hosting</p>
        <span>Silicon Pay live collection adapter included</span>
      </footer>

      {winner && showResult && (
        <div className="result" role="presentation">
          <section
            className="result-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="result-title"
          >
            <div className="result-crown">
              <span
                className={`bead-swatch bead-swatch--${winner}`}
                aria-hidden="true"
              />
              <h2 id="result-title">{PLAYER_NAME[winner]} wins</h2>
              <p>{phase}</p>
            </div>
            <div className="result-body">
              <div className="result-figures">
                <div>
                  <b>{baskets[winner]}</b>
                  <span>captured</span>
                </div>
                <div>
                  <b>{stats.moves}</b>
                  <span>moves</span>
                </div>
                <div>
                  <b>{formatTime(elapsed)}</b>
                  <span>duration</span>
                </div>
              </div>
              {mode === "paid" && (
                <div className="result-payout">
                  Winner settlement
                  <b>{(STAKE * 2).toLocaleString()} UGX</b>
                  less confirmed provider charges
                </div>
              )}
              <button className="primary-button" onClick={() => resetGame()}>
                Play again
              </button>
              <button
                className="primary-button primary-button--ghost"
                onClick={() => setShowResult(false)}
              >
                Look at the final board
              </button>
            </div>
          </section>
        </div>
      )}

      {showPayment && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal"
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
            <span className="label">Silicon Pay · live mobile money</span>
            <h2 id="payment-title">Fund both seats</h2>
            <p className="modal-copy">
              Each player contributes {STAKE} UGX. The match unlocks only after
              the provider confirms both transactions as successful.
            </p>

            <div className="seat-list">
              {[0, 1].map((seat) => {
                const player: Player = seat === 0 ? "black" : "white";
                const status = seatStatus[seat];
                return (
                  <div className="payment-seat" key={seat}>
                    <div className="payment-seat-heading">
                      <span
                        className={`bead-swatch bead-swatch--${player}`}
                        aria-hidden="true"
                      />
                      <div>
                        <strong>{PLAYER_NAME[player]}</strong>
                        <span>
                          {STAKE} UGX · {PLAYER_COLOUR[player]}
                        </span>
                      </div>
                      <em className={`seat-status seat-status--${status}`}>
                        {status === "idle"
                          ? "Not paid"
                          : status === "requesting"
                          ? "Sending"
                          : status === "pending"
                          ? "Confirm on phone"
                          : "Paid"}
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
              <b>{(STAKE * 2).toLocaleString()} UGX</b>
              <span>Winner settlement</span>
              <b>Pot less charges</b>
            </div>

            <button
              className="primary-button"
              disabled={!seatsFunded}
              onClick={startPaidMatch}
            >
              {seatsFunded ? "Open paid match" : "Waiting for both seats"}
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
            <span className="label">Rules reconstructed from your runs</span>
            <h2 id="rules-title">Follow the left of the player.</h2>
            <ol>
              <li>
                <b>Set</b>
                <p>
                  Two players use 32 holes, A1–D8. Every hole begins with two
                  beads. Player A is Black and owns rows A and B; Player B is
                  White and owns rows C and D.
                </p>
              </li>
              <li>
                <b>Start</b>
                <p>
                  White&apos;s first run begins from row C; Black&apos;s first
                  run begins from row B. After that, a player may begin from
                  either of their two rows.
                </p>
              </li>
              <li>
                <b>Open</b>
                <p>
                  On each player&apos;s first run, their original pair splits to
                  the two adjacent holes; the three on their left are lifted to
                  continue.
                </p>
              </li>
              <li>
                <b>Choose</b>
                <p>
                  Choose a non-empty hole. A hole with one bead cannot be chosen
                  while any of that player&apos;s holes contains two or more
                  beads. One-bead holes unlock when only singles remain.
                </p>
              </li>
              <li>
                <b>Relay</b>
                <p>
                  Sow one bead at a time along that player&apos;s left-hand
                  route. If the final bead joins other beads, lift the whole hole
                  and continue.
                </p>
              </li>
              <li>
                <b>Capture</b>
                <p>
                  A run stops when its final bead lands in an empty hole. If that
                  hole is in the inner row, first check the opponent&apos;s inner
                  hole in the same column. Only when it contains beads may both
                  opposing holes be captured. If it is empty, nothing in that
                  column is captured. Outer-row stops do not capture.
                </p>
              </li>
              <li>
                <b>Win</b>
                <p>
                  The match ends when a player has no beads left in either row,
                  or when a player resigns. The other player wins.
                </p>
              </li>
            </ol>
            <button
              className="primary-button"
              onClick={() => setShowRules(false)}
            >
              Return to the board
            </button>
          </section>
        </div>
      )}
    </>
  );
}
