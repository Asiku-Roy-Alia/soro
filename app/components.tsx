"use client";

import { PLAYER_COLOUR, PLAYER_NAME, pitKey, type PitRef, type Player, type RowName } from "./game-engine";

export const ownerForRow = (row: RowName): Player =>
  row === "A" || row === "B" ? "black" : "white";

/** Row A and C are sown right-to-left; B and D left-to-right. */
export const ROW_ARROW: Record<RowName, string> = {
  A: "←",
  B: "→",
  C: "←",
  D: "→",
};

export const ROUTE: Record<Player, string> = {
  black: "B1→B8 · A8→A1",
  white: "C8→C1 · D1→D8",
};

/**
 * Phyllotaxis packing: beads spiral outward from the centre of the hole, so a
 * pit with three beads reads differently from one with eleven.
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function beadSlots(count: number) {
  const spread = Math.max(count, 6);
  return Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt((index + 0.5) / spread) * 29;
    const angle = index * GOLDEN_ANGLE;
    return {
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
      rot: (index * 61) % 360,
    };
  });
}

export const beadSize = (count: number) =>
  count > 10 ? "19%" : count > 6 ? "23%" : "27%";

export type PreviewKind = "path" | "landing" | "capture" | null;

export function Pit({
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
  preview: PreviewKind;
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

export function Basket({
  player,
  count,
  registerNode,
}: {
  player: Player;
  count: number;
  registerNode: (player: Player, node: HTMLDivElement | null) => void;
}) {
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

export function Rail({
  player,
  label,
  sublabel,
  active,
  won,
  hand,
  thinking,
  presence,
}: {
  player: Player;
  label: string;
  sublabel: string;
  active: boolean;
  won: boolean;
  hand: number;
  thinking?: boolean;
  /** Online only: whether the seat is filled and its stream is live. */
  presence?: "empty" | "away" | "here";
}) {
  return (
    <div
      className={`rail rail--${player} ${active ? "rail--active" : ""} ${
        won ? "rail--won" : ""
      }`}
    >
      <span className={`bead-swatch bead-swatch--${player}`} aria-hidden="true" />
      <span className="rail-identity">
        <strong>
          {label}
          {presence && (
            <i
              className={`presence presence--${presence}`}
              title={
                presence === "here"
                  ? "Connected"
                  : presence === "away"
                  ? "Connection lost"
                  : "Seat empty"
              }
            />
          )}
        </strong>
        <span>{sublabel}</span>
      </span>
      <span className="rail-route">{ROUTE[player]}</span>
      {won ? (
        <span className="rail-state rail-state--won">Winner</span>
      ) : thinking ? (
        <span className="rail-state rail-state--think">Thinking…</span>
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

export function BeadSwatch({ player }: { player: Player }) {
  return (
    <span
      className={`bead-swatch bead-swatch--${player}`}
      aria-label={PLAYER_COLOUR[player]}
    />
  );
}
