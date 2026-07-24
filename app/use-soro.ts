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
  return "Ended in the outer row — no capture.";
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
  const [endReason, setEndReason] = useState<"eliminated" | "resigned" | null>(
    null
  );
  const [stats, setStats] = useState<MatchStats>(EMPTY_STATS);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [animating, setAnimating] = useState(false);
  const [activePit, setActivePit] = useState<string | null>(null);
  const [lastLanding, setLastLanding] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [hand, setHand] = useState(0);
  const [phase, setPhase] = useState(
    "Player B opens the match from any hole in row C."
  );
  const [preview, setPreviewState] = useState<Preview | null>(null);
  const [previewOn, setPreviewOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [speed, setSpeed] = useState<Speed>("natural");
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [thinking, setThinking] = useState(false);
  const [remote, setRemote] = useState<RemoteMatch | null>(null);
  const [connection, setConnection] = useState<"connecting" | "live" | "lost">(
    "connecting"
  );
  const [error, setError] = useState("");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const animationToken = useRef(0);
  const audioContext = useRef<AudioContext | null>(null);
  const arenaRef = useRef<HTMLDivElement>(null);
  const beadRef = useRef<HTMLDivElement>(null);
  const pitNodes = useRef(new Map<string, HTMLButtonElement>());
  const basketNodes = useRef(new Map<Player, HTMLDivElement>());
  const aiClient = useRef<AiClient | null>(null);
  const animatedPly = useRef(0);
  const boardRef = useRef(board);
  boardRef.current = board;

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

  const registerPit = useCallback(
    (key: string, node: HTMLButtonElement | null) => {
      if (node) pitNodes.current.set(key, node);
      else pitNodes.current.delete(key);
    },
    []
  );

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
            centreOf(pitNodes.current.get(origin)),
            centreOf(pitNodes.current.get(key)),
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
            centreOf(pitNodes.current.get(key)),
            centreOf(basketNodes.current.get(player)),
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
    [centreOf, hideBead, placeBead, playSound, timing.capture, timing.drop, timing.pickup]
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

  /** Local (hotseat and versus-computer) move application. */
  const runLocalMove = useCallback(
    async (start: PitRef) => {
      if (animating || winner) return;
      const player = turn;
      if (!legalStarts(board, player, firstTurns[player]).some((pit) => pitKey(pit) === pitKey(start))) {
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
      setBaskets((current) => ({
        ...current,
        [player]: current[player] + plan.captured,
      }));
      setFirstTurns((current) => ({ ...current, [player]: false }));
      recordMove(plan, player, start, note);

      if (eliminated) {
        setWinner(player);
        setEndReason("eliminated");
        setPhase(`${PLAYER_NAME[player]} wins — ${PLAYER_NAME[next]} has no beads left.`);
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

  /** Online: the server decides, then we replay its decision on this board. */
  const runRemoteMove = useCallback(
    async (match: RemoteMatch) => {
      const move = match.lastMove;
      if (!move || move.ply <= animatedPly.current) return;
      animatedPly.current = move.ply;

      const player = move.seat;
      const start: PitRef = {
        row: move.from[0] as PitRef["row"],
        column: Number(move.from[1]),
      };

      const token = animationToken.current + 1;
      animationToken.current = token;

      let plan: MovePlan | null = null;
      try {
        plan = planMove(boardRef.current, player, start, firstTurnsBefore(match, player));
      } catch {
        plan = null;
      }

      if (plan) {
        const finished = await animatePlan(plan, player, start, token);
        if (!finished) return;
        recordMove(plan, player, start, describeOutcome(plan, player));
      }

      // The server's board is the truth; snap to it either way.
      setBoard(match.board);
      setBaskets(match.baskets);
      setFirstTurns(match.firstTurns);
      setTurn(match.turn);
      setLastLanding(move.to);
      setAnimating(false);

      if (match.status === "finished" && match.winner) {
        setWinner(match.winner);
        setEndReason(match.endReason);
        setPhase(
          match.endReason === "resigned"
            ? `${PLAYER_NAME[otherPlayer(match.winner)]} resigned. ${PLAYER_NAME[match.winner]} wins.`
            : `${PLAYER_NAME[match.winner]} wins — no beads left.`
        );
      } else {
        setPhase(
          `${describeOutcome(plan ?? ({ captured: move.captured } as MovePlan), player)} ${
            PLAYER_NAME[match.turn]
          } to move.`
        );
        playSound("turn");
      }
    },
    [animatePlan, playSound, recordMove]
  );

  /** The move that just landed was played while that seat still had its flag. */
  const firstTurnsBefore = (match: RemoteMatch, player: Player) =>
    match.moveCount <= 2 && !match.firstTurns[player]
      ? true
      : match.firstTurns[player];

  // ---- Online transport -------------------------------------------------

  useEffect(() => {
    if (session.mode !== "online") return;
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
        try {
          setRemote(JSON.parse((event as MessageEvent).data) as RemoteMatch);
        } catch {
          // A malformed frame is not worth tearing the stream down for.
        }
      });
      source.onopen = () => !cancelled && setConnection("live");
      source.onerror = () => {
        if (cancelled) return;
        setConnection("lost");
        source?.close();
        retry = setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      cancelled = true;
      source?.close();
      if (retry) clearTimeout(retry);
    };
  }, [session]);

  // Drive the board from whatever the server last said.
  useEffect(() => {
    if (!remote || session.mode !== "online") return;
    if (animating) return;

    if (remote.lastMove && remote.lastMove.ply > animatedPly.current) {
      void runRemoteMove(remote);
      return;
    }

    // No new move: reconcile quietly (covers joins, resignations, reloads).
    setBoard(remote.board);
    setTurn(remote.turn);
    setFirstTurns(remote.firstTurns);
    setBaskets(remote.baskets);
    if (remote.status === "finished" && remote.winner) {
      setWinner(remote.winner);
      setEndReason(remote.endReason);
      if (remote.endReason === "resigned") {
        setPhase(
          `${PLAYER_NAME[otherPlayer(remote.winner)]} resigned. ${PLAYER_NAME[remote.winner]} wins.`
        );
      }
    } else if (remote.status === "waiting") {
      setPhase("Waiting for an opponent to join with the match code.");
    }
  }, [animating, remote, runRemoteMove, session.mode]);

  // ---- Computer opponent ------------------------------------------------

  useEffect(() => {
    if (session.mode !== "computer" || !aiSeat) return;
    if (winner || animating || thinking || turn !== aiSeat) return;

    let cancelled = false;
    setThinking(true);

    const flags =
      (firstTurns.black ? 1 << SIDE_OF.black : 0) |
      (firstTurns.white ? 1 << SIDE_OF.white : 0);

    const think = async () => {
      try {
        const thought = await aiClient.current?.think(
          boardToCells(board),
          SIDE_OF[aiSeat],
          flags,
          session.levelId,
          Math.floor(Math.random() * 0xffffffff)
        );
        if (cancelled) return;
        setThinking(false);
        if (thought?.move != null) {
          await runLocalMove(pitRefOfCell(thought.move));
        }
      } catch {
        if (!cancelled) {
          setThinking(false);
          setError("The opponent could not find a move.");
        }
      }
    };

    void think();
    return () => {
      cancelled = true;
    };
    // runLocalMove is intentionally omitted: it changes on every board update,
    // and re-running this effect mid-think would start a second search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiSeat, animating, board, firstTurns, session, thinking, turn, winner]);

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
          setRemote(data.match);
        } catch (caught) {
          setError(
            caught instanceof Error ? caught.message : "That move was rejected."
          );
        }
        return;
      }

      if (session.mode === "computer" && turn !== session.humanSeat) return;
      await runLocalMove(pit);
    },
    [animating, runLocalMove, session, turn, winner]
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
        if (data.ok && data.match) setRemote(data.match);
      } catch {
        setError("Could not reach the server to resign.");
      }
      return;
    }

    const resigned = session.mode === "computer" ? session.humanSeat : turn;
    animationToken.current += 1;
    hideBead();
    setWinner(otherPlayer(resigned));
    setEndReason("resigned");
    setAnimating(false);
    setThinking(false);
    setActivePit(null);
    setHand(0);
    setPhase(
      `${PLAYER_NAME[resigned]} resigned. ${PLAYER_NAME[otherPlayer(resigned)]} wins.`
    );
  }, [hideBead, session, turn, winner]);

  const undo = useCallback(() => {
    if (isOnline || animating || undoStack.length === 0) return;
    animationToken.current += 1;
    aiClient.current?.abandonAll();
    hideBead();

    // Against the computer, step back past its reply to your own turn.
    let index = 0;
    let snapshot = undoStack[0];
    if (session.mode === "computer") {
      while (
        index < undoStack.length - 1 &&
        undoStack[index].turn !== session.humanSeat
      ) {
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
    setThinking(false);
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
    setThinking(false);
    setActivePit(null);
    setLastLanding(null);
    setTrail([]);
    setPreviewState(null);
    setHand(0);
    setError("");
    setPhase("Player B opens the match from any hole in row C.");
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
    // state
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
    // refs
    arenaRef,
    beadRef,
    registerPit,
    registerBasket,
    // actions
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
