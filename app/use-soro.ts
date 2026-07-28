"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PLAYER_NAME,
  applyStep,
  createBoard,
  innerRow,
  legalStarts,
  ownedRows,
  pitKey,
  planMove,
  totalForPlayer,
  type Board,
  type MovePlan,
  type PitRef,
  type Player,
  type RowName,
} from "./game-engine";
import { AiClient } from "./engine/ai-client";
import { SIDE_OF, boardToCells, pitRefOfCell } from "./engine/position";
import { levelById } from "./engine/search";

export type Mode = "hotseat" | "computer" | "online";
export type Speed = "natural" | "quick";

export type Session =
  | { mode: "hotseat" }
  | { mode: "computer"; levelId: number; humanSeat: Player }
  | {
      mode: "online";
      matchId: string;
      code: string;
      token: string;
      seat: Player;
      stake: number;
    };

/**
 * The animation needs four DOM handles: the arena it measures against, the
 * bead in flight, and whichever hole and basket a step touches.
 *
 * They are looked up from the document rather than held in refs. Refs would
 * have to be created by the component and passed in, and the React Compiler
 * cannot then prove that writing to the nodes behind them is safe, so it reports
 * every field of the hook's return as a ref access. There is exactly one board
 * on the page, the lookups only run inside the animation loop (a couple per
 * second), and the markup already carries the attributes.
 */
const arenaElement = () =>
  document.querySelector<HTMLElement>("[data-soro-arena]");

const beadElement = () => document.querySelector<HTMLElement>("[data-soro-bead]");

const pitElement = (key: string) =>
  document.querySelector<HTMLElement>(`[data-testid="pit-${key}"]`);

const basketElement = (player: Player) =>
  document.querySelector<HTMLElement>(`[data-soro-basket="${player}"]`);

export type MatchStats = {
  moves: number;
  beadsSown: number;
  relays: number;
  captures: number;
  longestRun: number;
};

export type LogEntry = {
  player: Player;
  from: string;
  to: string;
  sown: number;
  captured: number;
  note: string;
};

export type Preview = {
  path: Set<string>;
  landing: string;
  captures: Set<string>;
  captured: number;
};

export type RemoteSeat = {
  seat: Player;
  name: string;
  paid: boolean;
  connected: boolean;
};

export type RemoteMatch = {
  id: string;
  code: string;
  stake: number;
  status: "waiting" | "active" | "finished";
  board: Board;
  turn: Player;
  firstTurns: Record<Player, boolean>;
  baskets: Record<Player, number>;
  winner: Player | null;
  endReason: "eliminated" | "resigned" | null;
  version: number;
  seats: RemoteSeat[];
  lastMove: {
    ply: number;
    seat: Player;
    from: string;
    to: string;
    sown: number;
    captured: number;
  } | null;
  moveCount: number;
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

const wait = (milliseconds: number) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const parsePit = (key: string): PitRef => ({
  row: key[0] as RowName,
  column: Number(key[1]),
});

type Snapshot = {
  board: Board;
  turn: Player;
  firstTurns: Record<Player, boolean>;
  baskets: Record<Player, number>;
  stats: MatchStats;
  log: LogEntry[];
  phase: string;
};

/** Describe what a finished run did, for the log and the status line. */
function describeOutcome(plan: MovePlan, player: Player): string {
  if (plan.captured > 0) {
    return `${plan.captured} beads taken from column ${plan.landing.column}.`;
  }
  if (plan.captureBlocked && plan.captureGate) {
    return `${pitKey(plan.captureGate)} is empty, so that column is protected.`;
  }
  if (plan.landing.row === innerRow(player)) return "Nothing opposite to take.";
  return "Ended in the outer row. No capture.";
}

export function useSoro(session: Session) {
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
  const [winner, setWinner] = useState<Player | null>(null);
  const [endReason, setEndReason] = useState<"eliminated" | "resigned" | null>(null);
  const [stats, setStats] = useState<MatchStats>(EMPTY_STATS);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [animating, setAnimating] = useState(false);
  const [activePit, setActivePit] = useState<string | null>(null);
  const [lastLanding, setLastLanding] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [hand, setHand] = useState(0);
  const [phase, setPhase] = useState(
    "White opens the match from any hole in row C."
  );
  const [preview, setPreviewState] = useState<Preview | null>(null);
  const [previewOn, setPreviewOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [speed, setSpeed] = useState<Speed>("natural");
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [remote, setRemote] = useState<RemoteMatch | null>(null);
  const [connection, setConnection] = useState<"connecting" | "live" | "lost">(
    "connecting"
  );
  const [error, setError] = useState("");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const animationToken = useRef(0);
  const audioContext = useRef<AudioContext | null>(null);
  const aiClient = useRef<AiClient | null>(null);

  /**
   * The authoritative online position, kept in refs rather than read from
   * state. Two moves can land in quick succession, and React will not have
   * committed the first before the second is reconciled.
   */
  const liveBoard = useRef<Board>(createBoard());
  const liveFirstTurns = useRef<Record<Player, boolean>>({
    black: true,
    white: true,
  });
  const animatedPly = useRef(0);
  const draining = useRef(false);
  const pendingRemote = useRef<RemoteMatch | null>(null);
  /** Highest match version already folded in, from either transport. */
  const lastVersion = useRef(-1);
  /** Poll cadence: brisk while the stream is not delivering, idle when it is. */
  const pollEvery = useRef(1500);

  const isOnline = session.mode === "online";
  const aiSeat: Player | null =
    session.mode === "computer" ? otherPlayer(session.humanSeat) : null;

  useEffect(() => {
    if (winner) return;
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - startedAt) / 1000)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [startedAt, winner]);

  useEffect(() => {
    const client = new AiClient();
    aiClient.current = client;
    return () => client.dispose();
  }, []);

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

  const timing = useMemo(
    () =>
      speed === "natural"
        ? { pickup: 520, drop: 380, capture: 190 }
        : { pickup: 200, drop: 130, capture: 80 },
    [speed]
  );

  const centreOf = useCallback((node: Element | undefined | null) => {
    const arena = arenaElement();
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
      const bead = beadElement();
      if (!bead || !from || !to || prefersReducedMotion()) return;
      bead.className = `flying-bead flying-bead--${colour}`;
      bead.style.transition = "none";
      bead.style.opacity = "1";
      bead.style.transform = `translate(${from.x}px, ${from.y}px) translate(-50%, -50%)`;
      void bead.offsetWidth;
      bead.style.transition = `transform ${duration}ms cubic-bezier(0.34, 0.78, 0.36, 1)`;
      bead.style.transform = `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)`;
    },
    []
  );

  const hideBead = useCallback(() => {
    const bead = beadElement();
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
        const frequencies = { pickup: 175, drop: 360, capture: 620, turn: 260 };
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

  /**
   * Play a run out bead by bead. Shared by all three modes: locally the plan
   * comes from the click, online it is recomputed from the move the server
   * accepted, so a remote move looks exactly like your own.
   */
  const animatePlan = useCallback(
    async (plan: MovePlan, player: Player, start: PitRef, token: number) => {
      setAnimating(true);
      setLastLanding(null);
      setTrail([]);
      setPhase(`${PLAYER_NAME[player]} lifts ${pitKey(start)}.`);

      let origin = pitKey(start);

      for (const step of plan.steps) {
        if (animationToken.current !== token) return false;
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
            centreOf(pitElement(origin)),
            centreOf(pitElement(key)),
            timing.drop,
            player
          );
          await wait(timing.drop);
          if (animationToken.current !== token) return false;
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
            centreOf(pitElement(key)),
            centreOf(basketElement(player)),
            timing.capture,
            otherPlayer(player)
          );
          await wait(timing.capture);
          if (animationToken.current !== token) return false;
          hideBead();
          setBoard((current) => applyStep(current, step));
          setBaskets((current) => ({
            ...current,
            [player]: current[player] + 1,
          }));
          playSound("capture");
        }
      }

      if (animationToken.current !== token) return false;
      hideBead();
      setActivePit(null);
      setTrail([]);
      setHand(0);
      setLastLanding(pitKey(plan.landing));
      return true;
    },
    [centreOf, hideBead, placeBead, playSound, timing]
  );

  const recordMove = useCallback(
    (plan: MovePlan, player: Player, start: PitRef, note: string) => {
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
        ].slice(0, 60)
      );
    },
    []
  );

  // ---- Local play (hotseat and versus computer) -------------------------

  const runLocalMove = useCallback(
    async (start: PitRef) => {
      if (animating || winner) return;
      const player = turn;
      const startKey = pitKey(start);
      if (!legalStarts(board, player, firstTurns[player]).some((pit) => pitKey(pit) === startKey)) {
        return;
      }

      const token = animationToken.current + 1;
      animationToken.current = token;
      const plan = planMove(board, player, start, firstTurns[player]);

      setUndoStack((current) =>
        [{ board, turn, firstTurns, baskets, stats, log, phase }, ...current].slice(0, 40)
      );
      setPreviewState(null);

      const finished = await animatePlan(plan, player, start, token);
      if (!finished) return;

      const note = describeOutcome(plan, player);
      const next = otherPlayer(player);
      const eliminated = totalForPlayer(plan.board, next) === 0;

      setBoard(plan.board);
      // The basket is not topped up here: animatePlan banks each captured bead
      // as it flies, so by this point it already holds them all.
      setFirstTurns((current) => ({ ...current, [player]: false }));
      recordMove(plan, player, start, note);

      if (eliminated) {
        setWinner(player);
        setEndReason("eliminated");
        setPhase(
          `${PLAYER_NAME[player]} wins. ${PLAYER_NAME[next]} has no beads left.`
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
      animatePlan,
      animating,
      baskets,
      board,
      firstTurns,
      log,
      phase,
      playSound,
      recordMove,
      stats,
      turn,
      winner,
    ]
  );

  const runLocalMoveRef = useRef(runLocalMove);
  useEffect(() => {
    runLocalMoveRef.current = runLocalMove;
  }, [runLocalMove]);

  // ---- Online reconciliation --------------------------------------------

  /**
   * Fold one server state into this board. If it carries a move we have not
   * played out yet, animate it first so a remote move looks like a local one,
   * then snap to the server's position either way.
   */
  const reconcile = useCallback(
    async (match: RemoteMatch) => {
      setRemote(match);
      const move = match.lastMove;

      if (move && move.ply > animatedPly.current) {
        animatedPly.current = move.ply;
        const player = move.seat;
        const start = parsePit(move.from);
        const token = animationToken.current + 1;
        animationToken.current = token;

        let plan: MovePlan | null = null;
        try {
          plan = planMove(
            liveBoard.current,
            player,
            start,
            liveFirstTurns.current[player]
          );
        } catch {
          plan = null; // Out of step with the server; the snap below recovers.
        }

        if (plan) {
          const finished = await animatePlan(plan, player, start, token);
          if (!finished) return;
          recordMove(plan, player, start, describeOutcome(plan, player));
        }
      }

      liveBoard.current = match.board;
      liveFirstTurns.current = match.firstTurns;

      setBoard(match.board);
      setTurn(match.turn);
      setFirstTurns(match.firstTurns);
      setBaskets(match.baskets);
      setAnimating(false);
      if (move) setLastLanding(move.to);

      if (match.status === "finished" && match.winner) {
        setWinner(match.winner);
        setEndReason(match.endReason);
        setPhase(
          match.endReason === "resigned"
            ? `${PLAYER_NAME[otherPlayer(match.winner)]} resigned. ${
                PLAYER_NAME[match.winner]
              } wins.`
            : `${PLAYER_NAME[match.winner]} wins. No beads left.`
        );
      } else if (match.status === "waiting") {
        setPhase("Waiting for an opponent to join with the match code.");
      } else if (move) {
        setPhase(
          `${move.captured > 0 ? `${move.captured} beads taken.` : "No capture."} ${
            PLAYER_NAME[match.turn]
          }'s move.`
        );
        playSound("turn");
      } else {
        setPhase(
          `Both seats are taken. ${PLAYER_NAME[match.turn]} opens from row ${innerRow(
            match.turn
          )}.`
        );
      }
    },
    [animatePlan, playSound, recordMove]
  );

  const reconcileRef = useRef(reconcile);
  useEffect(() => {
    reconcileRef.current = reconcile;
  }, [reconcile]);

  /**
   * Serialise incoming states: only ever one animation at a time.
   *
   * The same state now arrives from two sources, the event stream and the
   * poller, so anything at or below the last version handled is dropped. That
   * makes a redundant poll free rather than a re-render.
   */
  const enqueueRemote = useCallback((match: RemoteMatch) => {
    if (match.version <= lastVersion.current) return;
    lastVersion.current = match.version;
    pendingRemote.current = match;
    if (draining.current) return;
    draining.current = true;
    void (async () => {
      try {
        while (pendingRemote.current) {
          const next = pendingRemote.current;
          pendingRemote.current = null;
          await reconcileRef.current(next);
        }
      } finally {
        draining.current = false;
      }
    })();
  }, []);

  useEffect(() => {
    if (session.mode !== "online") return;
    // A different match: nothing seen yet, nothing animated yet.
    lastVersion.current = -1;
    animatedPly.current = 0;

    let cancelled = false;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      source = new EventSource(
        `/api/match/${session.matchId}/stream?token=${encodeURIComponent(session.token)}`
      );
      source.addEventListener("state", (event) => {
        if (cancelled) return;
        setConnection("live");
        // The stream is delivering, so the poller only needs to be a heartbeat.
        pollEvery.current = 20_000;
        try {
          enqueueRemote(JSON.parse((event as MessageEvent).data) as RemoteMatch);
        } catch {
          // A malformed frame is not worth tearing the stream down for.
        }
      });
      source.addEventListener("open", () => {
        if (!cancelled) setConnection("live");
      });
      source.addEventListener("error", () => {
        if (cancelled) return;
        // Hand the game back to the poller until the stream recovers.
        pollEvery.current = 1500;
        source?.close();
        retry = setTimeout(connect, 2500);
      });
    };

    connect();
    return () => {
      cancelled = true;
      source?.close();
      if (retry) clearTimeout(retry);
    };
  }, [enqueueRemote, session]);

  /**
   * Polling fallback.
   *
   * The event stream is the fast path, but it cannot be relied on everywhere.
   * LiteSpeed and Passenger buffer streamed responses, and Passenger may run
   * several application processes, so a move written by one process never
   * reaches a stream held open by another. Polling sidesteps both: the
   * database is the shared truth and any process can read it.
   *
   * While the stream is delivering, this idles at one request every 20s as a
   * heartbeat. When the stream is silent it takes over at 1.5s, which is what
   * carries the game on hosting where streaming does not survive.
   */
  useEffect(() => {
    if (session.mode !== "online") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
      try {
        const response = await fetch(
          `/api/match/${session.matchId}?token=${encodeURIComponent(session.token)}`,
          { cache: "no-store" }
        );
        const data = (await response.json()) as {
          ok?: boolean;
          match?: RemoteMatch;
        };
        if (!cancelled && data.ok && data.match) {
          // A working poll is a live match, whatever the stream is doing.
          setConnection("live");
          enqueueRemote(data.match);
        }
      } catch {
        // Offline or a blip; the next tick tries again.
      }
      if (!cancelled) timer = setTimeout(tick, pollEvery.current);
    };

    timer = setTimeout(tick, 800);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enqueueRemote, session]);

  // ---- Computer opponent ------------------------------------------------

  // Derived, not stored: if it is the machine's turn and nothing is moving on
  // the board, it is thinking.
  const thinking =
    session.mode === "computer" &&
    aiSeat !== null &&
    turn === aiSeat &&
    !winner &&
    !animating;

  useEffect(() => {
    if (session.mode !== "computer" || !aiSeat) return;
    if (winner || animating || turn !== aiSeat) return;

    let cancelled = false;
    void (async () => {
      const client = aiClient.current;
      if (!client) return;
      const flags =
        (firstTurns.black ? 1 << SIDE_OF.black : 0) |
        (firstTurns.white ? 1 << SIDE_OF.white : 0);
      try {
        const thought = await client.think(
          boardToCells(board),
          SIDE_OF[aiSeat],
          flags,
          session.levelId,
          Math.floor(Math.random() * 0xffffffff)
        );
        if (cancelled || thought?.move == null) return;
        await runLocalMoveRef.current(pitRefOfCell(thought.move));
      } catch {
        if (!cancelled) setError("The opponent could not find a move.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [aiSeat, animating, board, firstTurns, session, turn, winner]);

  // ---- Actions ----------------------------------------------------------

  const play = useCallback(
    async (pit: PitRef) => {
      setError("");
      if (winner || animating) return;

      if (session.mode === "online") {
        if (turn !== session.seat) return;
        setPreviewState(null);
        try {
          const response = await fetch(`/api/match/${session.matchId}/move`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: session.token, from: pitKey(pit) }),
          });
          const data = (await response.json()) as {
            ok?: boolean;
            match?: RemoteMatch;
            message?: string;
          };
          if (!data.ok || !data.match) {
            throw new Error(data.message || "That move was rejected.");
          }
          enqueueRemote(data.match);
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "That move was rejected.");
        }
        return;
      }

      if (session.mode === "computer" && turn !== session.humanSeat) return;
      await runLocalMove(pit);
    },
    [animating, enqueueRemote, runLocalMove, session, turn, winner]
  );

  const resign = useCallback(async () => {
    if (winner) return;
    if (session.mode === "online") {
      try {
        const response = await fetch(`/api/match/${session.matchId}/resign`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: session.token }),
        });
        const data = (await response.json()) as { ok?: boolean; match?: RemoteMatch };
        if (data.ok && data.match) enqueueRemote(data.match);
      } catch {
        setError("Could not reach the server to resign.");
      }
      return;
    }

    const resigned = session.mode === "computer" ? session.humanSeat : turn;
    animationToken.current += 1;
    aiClient.current?.abandonAll();
    hideBead();
    setWinner(otherPlayer(resigned));
    setEndReason("resigned");
    setAnimating(false);
    setActivePit(null);
    setHand(0);
    setPhase(
      `${PLAYER_NAME[resigned]} resigned. ${PLAYER_NAME[otherPlayer(resigned)]} wins.`
    );
  }, [enqueueRemote, hideBead, session, turn, winner]);

  const undo = useCallback(() => {
    if (isOnline || animating || undoStack.length === 0) return;
    animationToken.current += 1;
    aiClient.current?.abandonAll();
    hideBead();

    // Against the computer, step back past its reply to your own turn.
    let index = 0;
    let snapshot = undoStack[0];
    if (session.mode === "computer") {
      while (index < undoStack.length - 1 && snapshot.turn !== session.humanSeat) {
        index += 1;
        snapshot = undoStack[index];
      }
    }

    setBoard(snapshot.board);
    setTurn(snapshot.turn);
    setFirstTurns(snapshot.firstTurns);
    setBaskets(snapshot.baskets);
    setStats(snapshot.stats);
    setLog(snapshot.log);
    setPhase(snapshot.phase);
    setUndoStack(undoStack.slice(index + 1));
    setWinner(null);
    setEndReason(null);
    setLastLanding(null);
    setTrail([]);
    setPreviewState(null);
    setHand(0);
  }, [animating, hideBead, isOnline, session, undoStack]);

  const restart = useCallback(() => {
    if (isOnline) return;
    animationToken.current += 1;
    aiClient.current?.abandonAll();
    hideBead();
    setBoard(createBoard());
    setTurn("white");
    setFirstTurns({ black: true, white: true });
    setBaskets({ black: 0, white: 0 });
    setWinner(null);
    setEndReason(null);
    setStats(EMPTY_STATS);
    setLog([]);
    setUndoStack([]);
    setAnimating(false);
    setActivePit(null);
    setLastLanding(null);
    setTrail([]);
    setPreviewState(null);
    setHand(0);
    setError("");
    setPhase("White opens the match from any hole in row C.");
    setStartedAt(Date.now());
    setElapsed(0);
  }, [hideBead, isOnline]);

  const showPreview = useCallback(
    (pit: PitRef) => {
      if (!previewOn || animating || winner || thinking) return;
      if (!legal.has(pitKey(pit))) return;
      if (session.mode === "online" && turn !== session.seat) return;
      if (session.mode === "computer" && turn !== session.humanSeat) return;
      try {
        const plan = planMove(board, turn, pit, firstTurns[turn]);
        setPreviewState({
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
        setPreviewState(null);
      }
    },
    [animating, board, firstTurns, legal, previewOn, session, thinking, turn, winner]
  );

  const clearPreview = useCallback(() => setPreviewState(null), []);

  /** Whose input the board should currently accept. */
  const controllingSeat: Player | null =
    session.mode === "hotseat"
      ? turn
      : session.mode === "computer"
      ? session.humanSeat
      : session.seat;

  const canPlay =
    !animating &&
    !winner &&
    !thinking &&
    turn === controllingSeat &&
    (session.mode !== "online" || remote?.status === "active");

  const lockedSingles = ownedRows(turn).some((row) =>
    board[row].some(
      (seeds, index) => seeds === 1 && !legal.has(pitKey({ row, column: index + 1 }))
    )
  );

  return {
    board,
    turn,
    firstTurns,
    baskets,
    winner,
    endReason,
    stats,
    log,
    animating,
    thinking,
    activePit,
    lastLanding,
    trailStrength,
    hand,
    phase,
    preview,
    previewOn,
    soundOn,
    speed,
    legal,
    beadsInPlay,
    lockedSingles,
    canPlay,
    controllingSeat,
    undoDepth: undoStack.length,
    elapsed,
    error,
    remote,
    connection,
    play,
    resign,
    undo,
    restart,
    showPreview,
    clearPreview,
    setPreviewOn,
    setSoundOn,
    setSpeed,
    setError,
  };
}

export const AI_LEVELS = [1, 2, 3, 4].map((id) => levelById(id));
