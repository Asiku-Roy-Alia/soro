export type Player = "black" | "white";
export type RowName = "A" | "B" | "C" | "D";

export type PitRef = {
  row: RowName;
  column: number;
};

export type Board = Record<RowName, number[]>;

export type MoveStep =
  | {
      kind: "pickup";
      pit: PitRef;
      count: number;
      reason: "start" | "opening-relay" | "relay";
    }
  | {
      kind: "drop";
      pit: PitRef;
    }
  | {
      kind: "capture";
      pit: PitRef;
    };

export type MovePlan = {
  steps: MoveStep[];
  board: Board;
  landing: PitRef;
  captured: number;
  capturePits: PitRef[];
  captureBlocked: boolean;
  captureGate: PitRef | null;
  relayCount: number;
  sownCount: number;
  openingSplit: boolean;
};

export const ROWS: RowName[] = ["A", "B", "C", "D"];

export const PLAYER_NAME: Record<Player, string> = {
  black: "Player A",
  white: "Player B",
};

export const PLAYER_COLOUR: Record<Player, string> = {
  black: "Black",
  white: "White",
};

const makeRow = (row: RowName, columns: number[]): PitRef[] =>
  columns.map((column) => ({ row, column }));

// Each route follows the player's own left, as seen from their seat.
// Player A faces downward: B1 → B8 → A8 → A1.
// Player B faces upward: C8 → C1 → D1 → D8.
export const TRACKS: Record<Player, PitRef[]> = {
  black: [
    ...makeRow("B", [1, 2, 3, 4, 5, 6, 7, 8]),
    ...makeRow("A", [8, 7, 6, 5, 4, 3, 2, 1]),
  ],
  white: [
    ...makeRow("C", [8, 7, 6, 5, 4, 3, 2, 1]),
    ...makeRow("D", [1, 2, 3, 4, 5, 6, 7, 8]),
  ],
};

export function createBoard(): Board {
  return {
    A: Array(8).fill(2),
    B: Array(8).fill(2),
    C: Array(8).fill(2),
    D: Array(8).fill(2),
  };
}

export function cloneBoard(board: Board): Board {
  return {
    A: [...board.A],
    B: [...board.B],
    C: [...board.C],
    D: [...board.D],
  };
}

export function pitKey(pit: PitRef): string {
  return `${pit.row}${pit.column}`;
}

export function pitSeeds(board: Board, pit: PitRef): number {
  return board[pit.row][pit.column - 1];
}

function setPit(board: Board, pit: PitRef, value: number) {
  board[pit.row][pit.column - 1] = value;
}

function samePit(a: PitRef, b: PitRef) {
  return a.row === b.row && a.column === b.column;
}

function trackIndex(player: Player, pit: PitRef) {
  return TRACKS[player].findIndex((candidate) => samePit(candidate, pit));
}

export function nextPit(player: Player, pit: PitRef): PitRef {
  const track = TRACKS[player];
  const index = trackIndex(player, pit);
  if (index < 0) throw new Error(`${pitKey(pit)} is not owned by ${player}.`);
  return track[(index + 1) % track.length];
}

export function previousPit(player: Player, pit: PitRef): PitRef {
  const track = TRACKS[player];
  const index = trackIndex(player, pit);
  if (index < 0) throw new Error(`${pitKey(pit)} is not owned by ${player}.`);
  return track[(index + track.length - 1) % track.length];
}

export function innerRow(player: Player): RowName {
  return player === "black" ? "B" : "C";
}

export function ownedRows(player: Player): RowName[] {
  return player === "black" ? ["A", "B"] : ["C", "D"];
}

export function totalForPlayer(board: Board, player: Player): number {
  return ownedRows(player).reduce(
    (total, row) =>
      total + board[row].reduce((rowTotal, seeds) => rowTotal + seeds, 0),
    0
  );
}

export function legalStarts(
  board: Board,
  player: Player,
  isPlayersFirstTurn: boolean
): PitRef[] {
  const eligibleRows = isPlayersFirstTurn ? [innerRow(player)] : ownedRows(player);
  const occupied = eligibleRows.flatMap((row) =>
    board[row]
      .map((seeds, index) => ({
        seeds,
        pit: { row, column: index + 1 } as PitRef,
      }))
      .filter(({ seeds }) => seeds > 0)
  );

  const hasMultipleBeadHole = occupied.some(({ seeds }) => seeds > 1);
  return occupied
    .filter(({ seeds }) => !hasMultipleBeadHole || seeds > 1)
    .map(({ pit }) => pit);
}

function opponentCapturePits(player: Player, column: number): PitRef[] {
  return player === "white"
    ? [
        { row: "A", column },
        { row: "B", column },
      ]
    : [
        { row: "C", column },
        { row: "D", column },
      ];
}

export function planMove(
  sourceBoard: Board,
  player: Player,
  start: PitRef,
  isPlayersFirstTurn: boolean
): MovePlan {
  const legal = legalStarts(sourceBoard, player, isPlayersFirstTurn);
  if (!legal.some((pit) => samePit(pit, start))) {
    if (isPlayersFirstTurn && start.row !== innerRow(player)) {
      throw new Error("A player's first SORO run must start from the inner row.");
    }
    if (pitSeeds(sourceBoard, start) === 1) {
      throw new Error(
        "A one-bead hole cannot be chosen while an owned hole has more than one bead."
      );
    }
    throw new Error("Choose an eligible non-empty hole that you own.");
  }

  const board = cloneBoard(sourceBoard);
  const steps: MoveStep[] = [];
  let current = start;
  let hand = pitSeeds(board, start);
  let relayCount = 0;
  let sownCount = 0;
  let safety = 0;

  if (hand <= 0) {
    throw new Error("Choose a non-empty starting hole.");
  }

  const pickup = (
    pit: PitRef,
    reason: "start" | "opening-relay" | "relay"
  ) => {
    const count = pitSeeds(board, pit);
    setPit(board, pit, 0);
    steps.push({ kind: "pickup", pit, count, reason });
    return count;
  };

  const drop = (pit: PitRef) => {
    setPit(board, pit, pitSeeds(board, pit) + 1);
    steps.push({ kind: "drop", pit });
    sownCount += 1;
  };

  hand = pickup(start, "start");

  // The handwritten opening runs show each player's original pair splitting
  // to the adjacent holes. The player then lifts the three on their own left
  // and continues the normal relay route.
  const openingSplit = isPlayersFirstTurn && hand === 2;
  if (openingSplit) {
    const left = nextPit(player, start);
    const right = previousPit(player, start);
    drop(left);
    hand -= 1;
    drop(right);
    hand -= 1;
    current = left;
    hand = pickup(left, "opening-relay");
    relayCount += 1;
  }

  while (hand > 0 && safety < 4096) {
    while (hand > 0) {
      current = nextPit(player, current);
      drop(current);
      hand -= 1;
    }

    if (pitSeeds(board, current) > 1) {
      hand = pickup(current, "relay");
      relayCount += 1;
    }
    safety += 1;
  }

  if (safety >= 4096) {
    throw new Error("The run exceeded the safety limit.");
  }

  let capturePits: PitRef[] = [];
  let captureBlocked = false;
  let captureGate: PitRef | null = null;

  if (current.row === innerRow(player)) {
    const candidates = opponentCapturePits(player, current.column);
    const opponent = player === "black" ? "white" : "black";
    captureGate =
      candidates.find((pit) => pit.row === innerRow(opponent)) ?? null;
    captureBlocked =
      captureGate !== null && pitSeeds(board, captureGate) === 0;
    capturePits = captureBlocked ? [] : candidates;
  }

  let captured = 0;

  for (const pit of capturePits) {
    while (pitSeeds(board, pit) > 0) {
      setPit(board, pit, pitSeeds(board, pit) - 1);
      steps.push({ kind: "capture", pit });
      captured += 1;
    }
  }

  return {
    steps,
    board,
    landing: current,
    captured,
    capturePits,
    captureBlocked,
    captureGate,
    relayCount,
    sownCount,
    openingSplit,
  };
}

export function applyStep(board: Board, step: MoveStep): Board {
  const next = cloneBoard(board);
  if (step.kind === "pickup") {
    setPit(next, step.pit, 0);
  } else if (step.kind === "drop") {
    setPit(next, step.pit, pitSeeds(next, step.pit) + 1);
  } else {
    setPit(next, step.pit, Math.max(0, pitSeeds(next, step.pit) - 1));
  }
  return next;
}
